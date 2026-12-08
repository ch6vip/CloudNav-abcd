import { AIConfig } from '../../types';
import {
  authenticateRequest,
  buildCorsHeaders,
  CloudNavEnv,
  jsonResponse,
  validateExternalProxyUrl,
} from '../../shared/serverAuth';

const METHODS = 'POST, OPTIONS';
const AI_TIMEOUT_MS = 25_000;

export const normalizeOpenAIChatEndpoint = (rawBaseUrl: string): string => {
  const base = (rawBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) {
    return base;
  }
  if (/\/v\d+(?:alpha|beta)?$/i.test(base)) {
    return `${base}/chat/completions`;
  }
  return `${base}/v1/chat/completions`;
};

const callGeminiRest = async (
  apiKey: string,
  model: string,
  prompt: string,
  signal: AbortSignal
): Promise<string> => {
  const modelName = (model || 'gemini-2.5-flash').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
};

const callOpenAIRest = async (
  config: AIConfig,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<string> => {
  const endpoint = normalizeOpenAIChatEndpoint(config.baseUrl);
  const urlCheck = validateExternalProxyUrl(endpoint);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error);
  }

  const res = await fetch(urlCheck.url.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7,
    }),
    redirect: 'error',
    signal,
  });

  if (!res.ok) {
    throw new Error(`OpenAI Compatible API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '';
};

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, METHODS),
  });
};

export const onRequestPost = async (context: { request: Request; env: CloudNavEnv }) => {
  const { request, env } = context;

  if (!env.PASSWORD) {
    return jsonResponse(
      { error: 'Server misconfigured: PASSWORD not set' },
      request,
      METHODS,
      500
    );
  }

  const auth = await authenticateRequest(request, env);
  if (!auth.authenticated) {
    return jsonResponse({ error: 'Unauthorized' }, request, METHODS, 401);
  }

  try {
    const body = (await request.json()) as {
      action?: 'describe' | 'categorize';
      title?: string;
      url?: string;
      categories?: Array<{ id: string; name: string }>;
      config?: Partial<AIConfig>;
    };

    const rawStored = await env.CLOUDNAV_KV.get('ai_config');
    const storedConfig: Partial<AIConfig> = rawStored ? JSON.parse(rawStored) : {};

    const effectiveConfig: AIConfig = {
      provider: (body.config?.provider || storedConfig.provider || 'gemini') as AIConfig['provider'],
      apiKey: (body.config?.apiKey || storedConfig.apiKey || '').trim(),
      baseUrl: (body.config?.baseUrl ?? storedConfig.baseUrl ?? '').trim(),
      model: (body.config?.model || storedConfig.model || '').trim(),
    };

    if (!effectiveConfig.apiKey) {
      return jsonResponse({ error: '未配置 AI API Key' }, request, METHODS, 400);
    }

    const title = (body.title || '').trim();
    const url = (body.url || '').trim();
    if (!title || !url) {
      return jsonResponse({ error: 'Missing title or url' }, request, METHODS, 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
      if (body.action === 'describe') {
        const prompt = `Title: ${title}\nURL: ${url}\nPlease write a very short description (max 15 Chinese characters/words) in Simplified Chinese explaining what this website is for. Return ONLY the plain description text without quotes.`;
        const text =
          effectiveConfig.provider === 'gemini'
            ? await callGeminiRest(
                effectiveConfig.apiKey,
                effectiveConfig.model || 'gemini-2.5-flash',
                `I have a website bookmark.\n${prompt}`,
                controller.signal
              )
            : await callOpenAIRest(
                effectiveConfig,
                'You are a helpful assistant that summarizes website bookmarks concisely.',
                prompt,
                controller.signal
              );
        return jsonResponse({ result: text }, request, METHODS);
      }

      if (body.action === 'categorize') {
        const categories = Array.isArray(body.categories) ? body.categories : [];
        if (categories.length === 0) {
          return jsonResponse({ result: null }, request, METHODS);
        }
        const catList = categories.map((c) => `${c.id}: ${c.name}`).join('\n');
        const prompt = `Website: "${title}" (${url})\n\nAvailable Categories:\n${catList}\n\nReturn ONLY the exact 'id' of the best matching category from the list above.`;
        const raw =
          effectiveConfig.provider === 'gemini'
            ? await callGeminiRest(
                effectiveConfig.apiKey,
                effectiveConfig.model || 'gemini-2.5-flash',
                `Task: Categorize this website.\n${prompt}`,
                controller.signal
              )
            : await callOpenAIRest(
                effectiveConfig,
                'You are an intelligent classification assistant. Output ONLY the matching category ID.',
                prompt,
                controller.signal
              );
        const cleaned = raw.replace(/[`'"\s]/g, '');
        const matched = categories.find((c) => c.id === cleaned) || categories.find((c) => c.name === raw.trim());
        return jsonResponse({ result: matched ? matched.id : null }, request, METHODS);
      }

      return jsonResponse({ error: 'Invalid AI action' }, request, METHODS, 400);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed';
    return jsonResponse({ error: message }, request, METHODS, 502);
  }
};
