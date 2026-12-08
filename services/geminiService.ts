import { AIConfig } from '../types';

export interface AIGenerationResult {
  ok: boolean;
  text: string;
  error?: string;
}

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

const callOpenAICompatibleDirect = async (
  config: AIConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<AIGenerationResult> => {
  try {
    const endpoint = normalizeOpenAIChatEndpoint(config.baseUrl);
    const response = await fetch(endpoint, {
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
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        text: '',
        error: `AI 接口错误 (${response.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`,
      };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    if (!text) {
      return { ok: false, text: '', error: 'AI 返回内容为空' };
    }
    return { ok: true, text };
  } catch (e) {
    return {
      ok: false,
      text: '',
      error: e instanceof Error ? e.message : '网络请求失败',
    };
  }
};

const callGeminiDirect = async (
  config: AIConfig,
  contents: string
): Promise<AIGenerationResult> => {
  try {
    // 动态导入，避免将 @google/genai 打包进首屏主包
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: config.apiKey });
    const modelName = config.model || 'gemini-2.5-flash';
    const response = await ai.models.generateContent({
      model: modelName,
      contents,
    });
    const text = response.text ? response.text.trim() : '';
    if (!text) {
      return { ok: false, text: '', error: 'AI 未返回有效文本' };
    }
    return { ok: true, text };
  } catch (e) {
    return {
      ok: false,
      text: '',
      error: e instanceof Error ? e.message : 'Gemini 请求失败',
    };
  }
};

const tryServerAIProxy = async (payload: Record<string, unknown>): Promise<{
  available: boolean;
  ok: boolean;
  result: string | null;
  error?: string;
}> => {
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    // 纯前端 vite dev 场景无 Pages Functions 时回退到直连
    if (res.status === 404 || res.status === 405) {
      return { available: false, ok: false, result: null };
    }

    const data = (await res.json().catch(() => ({}))) as {
      result?: string | null;
      error?: string;
    };

    if (!res.ok) {
      return {
        available: true,
        ok: false,
        result: null,
        error: data.error || `AI 代理错误 (${res.status})`,
      };
    }

    return {
      available: true,
      ok: true,
      result: typeof data.result === 'string' ? data.result : null,
    };
  } catch {
    return { available: false, ok: false, result: null };
  }
};

/**
 * 使用已配置的 AI 生成网站简短中文描述（优先经由已鉴权的 /api/ai 代理以规避 CORS 与密钥暴露）
 */
export const generateLinkDescription = async (
  title: string,
  url: string,
  config: AIConfig
): Promise<AIGenerationResult> => {
  if (!config.apiKey) {
    return { ok: false, text: '', error: '请在设置中配置 API Key' };
  }

  const proxyRes = await tryServerAIProxy({
    action: 'describe',
    title,
    url,
    config,
  });

  if (proxyRes.available) {
    if (proxyRes.ok && proxyRes.result) {
      return { ok: true, text: proxyRes.result };
    }
    return { ok: false, text: '', error: proxyRes.error || '生成描述失败' };
  }

  const prompt = `Title: ${title}\nURL: ${url}\nPlease write a very short description (max 15 words) in Chinese (Simplified) that explains what this website is for. Return ONLY the description text. No quotes.`;

  if (config.provider === 'gemini') {
    return callGeminiDirect(config, `I have a website bookmark.\n${prompt}`);
  }
  return callOpenAICompatibleDirect(
    config,
    'You are a helpful assistant that summarizes website bookmarks.',
    prompt
  );
};

/**
 * 推荐匹配分类 ID（严格校验返回结果是否在现有分类列表中）
 */
export const suggestCategory = async (
  title: string,
  url: string,
  categories: Array<{ id: string; name: string }>,
  config: AIConfig
): Promise<string | null> => {
  if (!config.apiKey || categories.length === 0) return null;

  const proxyRes = await tryServerAIProxy({
    action: 'categorize',
    title,
    url,
    categories,
    config,
  });

  if (proxyRes.available) {
    if (proxyRes.ok && proxyRes.result && categories.some((c) => c.id === proxyRes.result)) {
      return proxyRes.result;
    }
    return null;
  }

  const catList = categories.map((c) => `${c.id}: ${c.name}`).join('\n');
  const prompt = `Website: "${title}" (${url})\n\nAvailable Categories:\n${catList}\n\nReturn ONLY the exact 'id' of the best matching category from the list above.`;

  const res =
    config.provider === 'gemini'
      ? await callGeminiDirect(config, `Task: Categorize this website.\n${prompt}`)
      : await callOpenAICompatibleDirect(
          config,
          'You are an intelligent classification assistant. You only output the matching category ID.',
          prompt
        );

  if (!res.ok || !res.text) return null;
  const cleaned = res.text.replace(/[`'"\s]/g, '');
  const matched =
    categories.find((c) => c.id === cleaned) ||
    categories.find((c) => c.name === res.text.trim());
  return matched ? matched.id : null;
};
