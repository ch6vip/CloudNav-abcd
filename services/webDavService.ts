import { BackupPayload, WebDavConfig } from '../types';

const callProxy = async <T>(
  operation: 'check' | 'upload' | 'download',
  config: WebDavConfig,
  payload?: BackupPayload,
  filename?: string
): Promise<{ ok: boolean; data?: T; error?: string }> => {
  try {
    const res = await fetch('/api/webdav', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, config, payload, filename }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return { ok: false, error: (typeof json.error === 'string' && json.error) || `WebDAV 错误 (${res.status})` };
    }
    return { ok: true, data: json as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '网络请求失败' };
  }
};

export const checkWebDavConnection = async (config: WebDavConfig) => {
  if (!config.url || !config.username || !config.password) {
    return { success: false, error: '请填写完整的 WebDAV 服务器地址、用户名和密码' };
  }
  const res = await callProxy<{ success?: boolean; status?: number }>('check', config);
  return res.ok && res.data?.success
    ? { success: true }
    : { success: false, error: res.error || `连接失败 (HTTP ${res.data?.status ?? '未知'})` };
};

export const uploadBackup = async (config: WebDavConfig, data: BackupPayload) => {
  const res = await callProxy<{ success?: boolean; status?: number }>('upload', config, data);
  return res.ok && res.data?.success
    ? { success: true }
    : { success: false, error: res.error || `上传失败 (HTTP ${res.data?.status ?? '未知'})` };
};

export const uploadBackupWithTimestamp = async (config: WebDavConfig, data: BackupPayload) => {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').split('.')[0];
  const filename = `cloudnav_backup_${ts}.json`;
  const res = await callProxy<{ success?: boolean; status?: number }>('upload', config, data, filename);
  return res.ok && res.data?.success
    ? { success: true, filename }
    : { success: false, filename, error: res.error || `上传失败 (HTTP ${res.data?.status ?? '未知'})` };
};

export const downloadBackup = async (config: WebDavConfig) => {
  const res = await callProxy<BackupPayload>('download', config);
  if (!res.ok) return { data: null, error: res.error };
  return res.data && Array.isArray(res.data.links) && Array.isArray(res.data.categories)
    ? { data: res.data }
    : { data: null, error: '备份文件格式无效' };
};
