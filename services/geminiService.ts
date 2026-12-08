import { AIConfig } from '../types';

export interface AIGenerationResult {
  ok: boolean;
  text: string;
  error?: string;
}

export const normalizeOpenAIChatEndpoint = (raw: string): string => {
  const base = (raw || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  return /\/v\d+(?:alpha|beta)?$/i.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
};

const callDirect = async (cfg: AIConfig, systemPrompt: string, userPrompt: string): Promise<AIGenerationResult> => {
  try {
    if (cfg.provider === 'gemini') {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: cfg.apiKey });
      const res = await ai.models.generateContent({
        model: cfg.model || 'gemini-2.5-flash',
        contents: `${systemPrompt}\n${userPrompt}`,
      });
      const text = res.text?.trim() || '';
      return text ? { ok: true, text } : { ok: false, text: '', error: 'AI 未返回有效文本' };
    }
    const res = await fetch(normalizeOpenAIChatEndpoint(cfg.baseUrl), {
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
    });
    if (!res.ok) return { ok: false, text: '', error: `AI 接口错误 (${res.status})` };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    return text ? { ok: true, text } : { ok: false, text: '', error: 'AI 返回内容为空' };
  } catch (e) {
    return { ok: false, text: '', error: e instanceof Error ? e.message : '网络请求失败' };
  }
};

const callProxy = async (payload: Record<string, unknown>) => {
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 404 || res.status === 405) return null;
    const data = (await res.json().catch(() => ({}))) as { result?: string | null; error?: string };
    return res.ok
      ? { ok: true, result: typeof data.result === 'string' ? data.result : null }
      : { ok: false, result: null, error: data.error || `AI 代理错误 (${res.status})` };
  } catch {
    return null;
  }
};

export const generateLinkDescription = async (
  title: string,
  url: string,
  config: AIConfig
): Promise<AIGenerationResult> => {
  if (!config.apiKey) return { ok: false, text: '', error: '请在设置中配置 API Key' };
  const proxy = await callProxy({ action: 'describe', title, url, config });
  if (proxy) return proxy.ok && proxy.result ? { ok: true, text: proxy.result } : { ok: false, text: '', error: proxy.error || '生成描述失败' };
  return callDirect(
    config,
    'You summarize website bookmarks concisely.',
    `Title: ${title}\nURL: ${url}\nWrite a very short description (max 15 Chinese words) in Simplified Chinese. Return ONLY plain text without quotes.`
  );
};

export const suggestCategory = async (
  title: string,
  url: string,
  categories: Array<{ id: string; name: string }>,
  config: AIConfig
): Promise<string | null> => {
  if (!config.apiKey || categories.length === 0) return null;
  const proxy = await callProxy({ action: 'categorize', title, url, categories, config });
  if (proxy) return proxy.ok && proxy.result && categories.some((c) => c.id === proxy.result) ? proxy.result : null;
  const res = await callDirect(
    config,
    'Output ONLY the matching category ID.',
    `Website: "${title}" (${url})\nCategories:\n${categories.map((c) => `${c.id}: ${c.name}`).join('\n')}\nReturn ONLY the exact id.`
  );
  if (!res.ok) return null;
  const cleaned = res.text.replace(/[`'"\s]/g, '');
  return (categories.find((c) => c.id === cleaned) || categories.find((c) => c.name === res.text.trim()))?.id ?? null;
};
