import { AIConfig } from '../../types';
import {
  authenticateRequest,
  buildCorsHeaders,
  CloudNavEnv,
  jsonResponse,
  validateExternalProxyUrl,
} from '../../shared/serverAuth';

const METHODS = 'POST, OPTIONS';

export const normalizeOpenAIChatEndpoint = (raw: string): string => {
  const base = (raw || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  return /\/v\d+(?:alpha|beta)?$/i.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
};

const runAI = async (cfg: AIConfig, systemPrompt: string, userPrompt: string, signal: AbortSignal): Promise<string> => {
  if (cfg.provider === 'gemini') {
    const model = (cfg.model || 'gemini-2.5-flash').trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${systemPrompt}\n${userPrompt}` }] }] }),
        signal,
      }
    );
    if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
    const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  }

  const check = validateExternalProxyUrl(normalizeOpenAIChatEndpoint(cfg.baseUrl));
  if (!check.ok) throw new Error(check.error);
  const res = await fetch(check.url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7,
    }),
    redirect: 'error',
    signal,
  });
  if (!res.ok) throw new Error(`OpenAI Compatible API HTTP ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || '';
};

export const onRequestOptions = async ({ request }: { request: Request }) =>
  new Response(null, { status: 204, headers: buildCorsHeaders(request, METHODS) });

export const onRequestPost = async ({ request, env }: { request: Request; env: CloudNavEnv }) => {
  if (!env.PASSWORD) return jsonResponse({ error: 'Server misconfigured: PASSWORD not set' }, request, METHODS, 500);
  if (!(await authenticateRequest(request, env)).authenticated) return jsonResponse({ error: 'Unauthorized' }, request, METHODS, 401);

  try {
    const body = (await request.json()) as {
      action?: 'describe' | 'categorize';
      title?: string;
      url?: string;
      categories?: Array<{ id: string; name: string }>;
      config?: Partial<AIConfig>;
    };
    const stored = JSON.parse((await env.CLOUDNAV_KV.get('ai_config')) || '{}') as Partial<AIConfig>;
    const cfg: AIConfig = {
      provider: (body.config?.provider || stored.provider || 'gemini') as AIConfig['provider'],
      apiKey: (body.config?.apiKey || stored.apiKey || '').trim(),
      baseUrl: (body.config?.baseUrl ?? stored.baseUrl ?? '').trim(),
      model: (body.config?.model || stored.model || '').trim(),
    };
    if (!cfg.apiKey) return jsonResponse({ error: '未配置 AI API Key' }, request, METHODS, 400);

    const title = (body.title || '').trim();
    const url = (body.url || '').trim();
    if (!title || !url) return jsonResponse({ error: 'Missing title or url' }, request, METHODS, 400);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      if (body.action === 'describe') {
        const result = await runAI(
          cfg,
          'You summarize website bookmarks concisely.',
          `Title: ${title}\nURL: ${url}\nWrite a very short description (max 15 Chinese chars) in Simplified Chinese. Return ONLY plain text without quotes.`,
          ctrl.signal
        );
        return jsonResponse({ result }, request, METHODS);
      }
      if (body.action === 'categorize') {
        const cats = Array.isArray(body.categories) ? body.categories : [];
        if (cats.length === 0) return jsonResponse({ result: null }, request, METHODS);
        const raw = await runAI(
          cfg,
          'Output ONLY the matching category ID.',
          `Website: "${title}" (${url})\nCategories:\n${cats.map((c) => `${c.id}: ${c.name}`).join('\n')}\nReturn ONLY the exact id.`,
          ctrl.signal
        );
        const cleaned = raw.replace(/[`'"\s]/g, '');
        const matched = cats.find((c) => c.id === cleaned) || cats.find((c) => c.name === raw.trim());
        return jsonResponse({ result: matched?.id ?? null }, request, METHODS);
      }
      return jsonResponse({ error: 'Invalid AI action' }, request, METHODS, 400);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'AI request failed' }, request, METHODS, 502);
  }
};
