import { BackupPayload, WebDavConfig } from '../types';

export interface WebDavActionResult {
  success: boolean;
  error?: string;
}

export interface WebDavDownloadResult {
  data: BackupPayload | null;
  error?: string;
}

const callWebDavProxy = async <T>(
  operation: 'check' | 'upload' | 'download',
  config: WebDavConfig,
  payload?: BackupPayload,
  filename?: string
): Promise<{ ok: boolean; data?: T; error?: string }> => {
  try {
    const response = await fetch('/api/webdav', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operation,
        config,
        payload,
        filename,
      }),
    });

    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

    if (!response.ok) {
      const errorMsg =
        (typeof json.error === 'string' && json.error) ||
        `WebDAV 代理错误 (${response.status})`;
      return { ok: false, error: errorMsg };
    }

    return { ok: true, data: json as T };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : '网络请求失败',
    };
  }
};

export const checkWebDavConnection = async (
  config: WebDavConfig
): Promise<WebDavActionResult> => {
  if (!config.url || !config.username || !config.password) {
    return { success: false, error: '请填写完整的 WebDAV 服务器地址、用户名和密码' };
  }
  const res = await callWebDavProxy<{ success?: boolean; status?: number }>('check', config);
  if (!res.ok) {
    return { success: false, error: res.error };
  }
  if (res.data?.success === true) {
    return { success: true };
  }
  return {
    success: false,
    error: `连接失败 (HTTP ${res.data?.status ?? '未知'})`,
  };
};

export const uploadBackup = async (
  config: WebDavConfig,
  data: BackupPayload
): Promise<WebDavActionResult> => {
  const res = await callWebDavProxy<{ success?: boolean; status?: number }>(
    'upload',
    config,
    data
  );
  if (!res.ok) {
    return { success: false, error: res.error };
  }
  return res.data?.success === true
    ? { success: true }
    : { success: false, error: `上传失败 (HTTP ${res.data?.status ?? '未知'})` };
};

export const uploadBackupWithTimestamp = async (
  config: WebDavConfig,
  data: BackupPayload
): Promise<{ success: boolean; filename: string; error?: string }> => {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').replace('T', '_').split('.')[0];
  const filename = `cloudnav_backup_${timestamp}.json`;
  const res = await callWebDavProxy<{ success?: boolean; status?: number }>(
    'upload',
    config,
    data,
    filename
  );
  if (!res.ok) {
    return { success: false, filename, error: res.error };
  }
  return res.data?.success === true
    ? { success: true, filename }
    : { success: false, filename, error: `上传失败 (HTTP ${res.data?.status ?? '未知'})` };
};

export const downloadBackup = async (
  config: WebDavConfig
): Promise<WebDavDownloadResult> => {
  const res = await callWebDavProxy<BackupPayload>('download', config);
  if (!res.ok) {
    return { data: null, error: res.error };
  }
  if (res.data && Array.isArray(res.data.links) && Array.isArray(res.data.categories)) {
    return { data: res.data };
  }
  return { data: null, error: '备份文件格式无效' };
};
