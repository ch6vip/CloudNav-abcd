export interface ExtensionGeneratorOptions {
  navTitle: string;
  domain: string;
  password: string;
  browserType: 'chrome' | 'firefox';
}

export const generateExtensionFiles = ({ navTitle, domain, password, browserType }: ExtensionGeneratorOptions) => {
  const safeDomain = domain.replace(/\/+$/, '');
  const manifestObj: Record<string, unknown> = {
    manifest_version: 3,
    name: `${navTitle || 'CloudNav'} Pro`,
    version: '7.7',
    minimum_chrome_version: '116',
    description: 'CloudNav - 极速侧边栏与智能收藏',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'storage', 'favicon', 'contextMenus', 'notifications', 'tabs'],
    host_permissions: [safeDomain ? `${safeDomain}/*` : 'https://*/*'],
    background: { service_worker: 'background.js' },
    action: { default_title: '打开侧边栏 (Ctrl+Shift+E)' },
    side_panel: { default_path: 'sidebar.html' },
    icons: { '128': 'icon.png' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Ctrl+Shift+E', mac: 'Command+Shift+E' },
        description: '打开/关闭 CloudNav 侧边栏',
      },
    },
    ...(browserType === 'firefox' ? { browser_specific_settings: { gecko: { id: 'cloudnav@example.com', strict_min_version: '109.0' } } } : {}),
  };

  const cfgBlock = `const CONFIG = { apiBase: ${JSON.stringify(safeDomain)}, password: ${JSON.stringify(password)} };`;

  const backgroundJs = `// CloudNav Assistant v7.7
${cfgBlock}
let linkCache = [], categoryCache = [];
const windowPorts = {};
const ctx = ['page', 'link', 'action'];
const clean = (u) => (u || '').replace(/\\/+$/, '').toLowerCase();

const refreshCache = async () => {
  const { cloudnav_data } = await chrome.storage.local.get('cloudnav_data');
  if (cloudnav_data) { linkCache = cloudnav_data.links || []; categoryCache = cloudnav_data.categories || []; }
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  refreshCache().then(buildMenus);
});
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.cloudnav_data) refreshCache().then(buildMenus); });

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'cloudnav_sidebar') return;
  port.onMessage.addListener((m) => {
    if (m.type === 'init' && m.windowId) {
      windowPorts[m.windowId] = port;
      port.onDisconnect.addListener(() => { if (windowPorts[m.windowId] === port) delete windowPorts[m.windowId]; });
    }
  });
});

chrome.action.onClicked.addListener(async ({ windowId }) => {
  const p = windowPorts[windowId];
  if (p) { try { p.postMessage({ action: 'close_panel' }); return; } catch { delete windowPorts[windowId]; } }
  chrome.sidePanel.open({ windowId }).catch(console.error);
});

function buildMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'cloudnav_root', title: '⚡ 保存到 CloudNav', contexts: ctx });
    const parents = categoryCache.filter((c) => !c.parentId);
    if (!parents.length) {
      chrome.contextMenus.create({ id: 'save_to_common', parentId: 'cloudnav_root', title: '默认分类', contexts: ctx });
      return;
    }
    parents.forEach((cat) => {
      const subs = categoryCache.filter((c) => c.parentId === cat.id);
      if (subs.length) {
        const pid = \`parent_\${cat.id}\`;
        chrome.contextMenus.create({ id: pid, parentId: 'cloudnav_root', title: cat.name, contexts: ctx });
        chrome.contextMenus.create({ id: \`save_to_\${cat.id}\`, parentId: pid, title: \`保存到 \${cat.name}\`, contexts: ctx });
        chrome.contextMenus.create({ id: \`sep_\${cat.id}\`, parentId: pid, type: 'separator', contexts: ctx });
        subs.forEach((s) => chrome.contextMenus.create({ id: \`save_to_\${s.id}\`, parentId: pid, title: s.name, contexts: ctx }));
      } else {
        chrome.contextMenus.create({ id: \`save_to_\${cat.id}\`, parentId: 'cloudnav_root', title: cat.name, contexts: ctx });
      }
    });
  });
}

const updateMenuTitle = (url) => {
  if (!url) return;
  const exists = linkCache.some((l) => clean(l.url) === clean(url));
  chrome.contextMenus.update('cloudnav_root', { title: exists ? '⚠️ 已存在 - 保存到 CloudNav' : '⚡ 保存到 CloudNav' }, () => void chrome.runtime.lastError);
};

chrome.tabs.onActivated.addListener(async ({ tabId }) => { try { const t = await chrome.tabs.get(tabId); updateMenuTitle(t?.url); } catch {} });
chrome.tabs.onUpdated.addListener((_, info, tab) => { if (info.status === 'complete' && tab.active) updateMenuTitle(tab.url); });
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (id.startsWith('save_to_')) {
    const url = info.linkUrl || tab?.url;
    if (url) saveLink(tab?.title || '未命名', url, id.slice(8));
  }
});

async function saveLink(title, url, categoryId) {
  if (!CONFIG.password) return notify('保存失败', '未配置密码，请重新导出扩展并填入密码');
  let icon = '';
  try { icon = \`https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=\${encodeURIComponent(new URL(url).origin)}\`; } catch {}
  try {
    const res = await fetch(\`\${CONFIG.apiBase}/api/link\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-password': CONFIG.password },
      body: JSON.stringify({ title, url, categoryId, icon }),
    });
    if (res.ok) {
      notify('保存成功', '已保存到 CloudNav');
      chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
      linkCache.unshift({ id: String(Date.now()), title, url, categoryId, icon });
      updateMenuTitle(url);
    } else notify('保存失败', \`服务器错误: \${res.status}\`);
  } catch { notify('保存失败', '网络请求错误'); }
}

const notify = (title, message) => chrome.notifications.create({ type: 'basic', iconUrl: 'icon.png', title, message, priority: 1 });
`;

  const sidebarHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
:root{--bg:#fff;--text:#1e293b;--border:#e2e8f0;--hover:#f1f5f9;--accent:#3b82f6;--muted:#64748b}
@media(prefers-color-scheme:dark){:root{--bg:#0f172a;--text:#f1f5f9;--border:#334155;--hover:#1e293b;--accent:#60a5fa;--muted:#94a3b8}}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text);padding-bottom:20px;box-sizing:border-box}
.header{position:sticky;top:0;padding:10px 12px;background:var(--bg);border-bottom:1px solid var(--border);z-index:10;display:flex;gap:8px}
.search-input{flex:1;padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--hover);color:var(--text);outline:none;font-size:13px}
.search-input:focus{border-color:var(--accent)}
.refresh-btn{width:30px;display:flex;align-items:center;justify-content:center;border:1px solid var(--border);background:var(--hover);border-radius:8px;color:var(--muted);cursor:pointer}
.rotating{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.content{padding:6px}.cat-header{padding:8px 10px;font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:8px;border-radius:8px;user-select:none}
.cat-header:hover,.link-item:hover{background:var(--hover)}.cat-arrow{width:14px;height:14px;color:var(--muted);transition:transform .2s}
.cat-header.active .cat-arrow{transform:rotate(90deg);color:var(--accent)}.lock-icon{width:14px;height:14px;color:#f59e0b;margin-left:auto}
.cat-links{display:none;padding-left:8px;margin-bottom:8px}.cat-header.active+.cat-links{display:block}
.sub-cat-title{padding:4px 8px;font-size:11px;font-weight:700;color:var(--muted);display:flex;align-items:center;justify-content:space-between;cursor:pointer}
.link-item{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;text-decoration:none;color:var(--text)}
.link-icon{width:16px;height:16px;flex-shrink:0;display:flex;align-items:center;justify-content:center}.link-icon img{width:100%;height:100%;object-fit:contain}
.link-title{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.empty,.loading{text-align:center;padding:24px;color:var(--muted);font-size:12px}
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;align-items:center;justify-content:center;z-index:100;backdrop-filter:blur(2px)}
.modal-overlay.show{display:flex}.modal-content{background:var(--bg);padding:20px;border-radius:12px;width:240px;border:1px solid var(--border)}
.modal-title{font-size:14px;font-weight:600;margin-bottom:12px;text-align:center}.modal-input{width:100%;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--hover);color:var(--text);margin-bottom:12px;box-sizing:border-box;text-align:center}
.modal-btns{display:flex;gap:8px}.modal-btn{flex:1;padding:8px;border-radius:8px;border:none;font-size:13px;cursor:pointer}.modal-btn-confirm{background:var(--accent);color:#fff}.modal-btn-cancel{background:var(--hover);color:var(--text)}
</style></head><body>
<div class="header"><input id="search" class="search-input" placeholder="搜索..." autocomplete="off"><button id="refresh" class="refresh-btn" title="同步">↻</button></div>
<div id="content" class="content"><div class="loading">初始化...</div></div>
<div id="auth-modal" class="modal-overlay"><div class="modal-content"><div id="auth-title" class="modal-title">请输入密码</div><input type="password" id="auth-input" class="modal-input" placeholder="密码"><div class="modal-btns"><button id="auth-cancel" class="modal-btn modal-btn-cancel">取消</button><button id="auth-confirm" class="modal-btn modal-btn-confirm">确定</button></div></div></div>
<script src="sidebar.js"></script></body></html>`;

  const sidebarJs = `${cfgBlock}
const CACHE_KEY = 'cloudnav_data';
const escapeHtml = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
const isSafeUrl = (u) => { try { const p = new URL(u).protocol; return p === 'http:' || p === 'https:'; } catch { return false; } };
try {
  const port = chrome.runtime.connect({ name: 'cloudnav_sidebar' });
  chrome.windows.getCurrent((w) => w && port.postMessage({ type: 'init', windowId: w.id }));
  port.onMessage.addListener((m) => m.action === 'close_panel' && window.close());
} catch {}

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const [container, searchInput, refreshBtn, authModal, authTitle, authInput] = ['content','search','refresh','auth-modal','auth-title','auth-input'].map($);
  let allLinks = [], allCategories = [], currentAuthCat = null;
  const expanded = new Set(), unlocked = new Set();
  const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="cat-arrow"><polyline points="9 18 15 12 9 6"/></svg>';
  const lockSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="lock-icon"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

  const hasPwd = (c) => Boolean(c && (c.hasPassword || c.passwordHash || c.password));
  const getLockedAncestor = (c) => {
    if (!c) return null;
    if (hasPwd(c) && !unlocked.has(c.id)) return c;
    return c.parentId ? getLockedAncestor(allCategories.find((x) => x.id === c.parentId)) : null;
  };
  const isLocked = (id) => Boolean(getLockedAncestor(allCategories.find((x) => x.id === id)));
  const showAuth = (cat) => { currentAuthCat = cat; authTitle.textContent = \`解锁 "\${cat.name}"\`; authInput.value = ''; authModal.classList.add('show'); authInput.focus(); };
  const hideAuth = () => { authModal.classList.remove('show'); currentAuthCat = null; };
  const toggleCat = (id, open = false) => {
    const el = document.querySelector(\`.cat-header[data-id="\${CSS.escape(id)}"]\`);
    if (!el) return;
    if (open) { el.classList.add('active'); expanded.add(id); }
    else { el.classList.toggle('active') ? expanded.add(id) : expanded.delete(id); }
  };

  $('auth-cancel').onclick = hideAuth;
  $('auth-confirm').onclick = async () => {
    const targetCat = currentAuthCat;
    if (!targetCat) return;
    let ok = false;
    try {
      const res = await fetch(\`\${CONFIG.apiBase}/api/storage\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-password': CONFIG.password },
        body: JSON.stringify({ action: 'verifyCategoryPassword', categoryId: targetCat.id, password: authInput.value }),
      });
      ok = res.ok && (await res.json()).valid === true;
    } catch { ok = Boolean(targetCat.password && authInput.value === targetCat.password); }
    if (ok) {
      unlocked.add(targetCat.id);
      const isParent = !targetCat.parentId;
      hideAuth();
      render(searchInput.value);
      if (isParent) toggleCat(targetCat.id, true);
    } else { alert('密码错误'); authInput.value = ''; authInput.focus(); }
  };
  authInput.onkeydown = (e) => { if (e.key === 'Enter') $('auth-confirm').onclick(); if (e.key === 'Escape') hideAuth(); };

  const favicon = (u) => { try { const f = new URL(chrome.runtime.getURL('/_favicon/')); f.searchParams.set('pageUrl', u); f.searchParams.set('size', '32'); return f.toString(); } catch { return ''; } };
  const linkRow = (l, pad = '') => isSafeUrl(l.url)
    ? \`<a href="\${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="link-item" \${pad}><div class="link-icon"><img src="\${escapeHtml(favicon(l.url))}" alt=""/></div><div class="link-title">\${escapeHtml(l.title)}</div></a>\`
    : '';

  container.addEventListener('click', (e) => {
    const h = e.target.closest('.cat-header');
    if (h) {
      const locked = getLockedAncestor(allCategories.find((c) => c.id === h.dataset.id));
      return locked ? showAuth(locked) : toggleCat(h.dataset.id);
    }
    const sub = e.target.closest('.sub-cat-title');
    if (sub?.dataset.id) {
      const locked = getLockedAncestor(allCategories.find((c) => c.id === sub.dataset.id));
      if (locked) showAuth(locked);
    }
  });

  const render = (filter = '') => {
    const q = filter.toLowerCase();
    const match = (l) => !q || (l.title || '').toLowerCase().includes(q) || (l.url || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q);
    let html = '';
    allCategories.filter((c) => !c.parentId).forEach((cat) => {
      const locked = isLocked(cat.id);
      const direct = locked ? [] : allLinks.filter((l) => l.categoryId === cat.id && match(l));
      const subs = locked ? [] : allCategories.filter((s) => s.parentId === cat.id)
        .map((s) => ({ ...s, locked: isLocked(s.id), links: isLocked(s.id) ? [] : allLinks.filter((l) => l.categoryId === s.id && match(l)) }))
        .filter((s) => s.links.length || (s.locked && !q));
      if (!locked && !direct.length && !subs.length) return;
      html += \`<div class="cat-group"><div class="cat-header \${expanded.has(cat.id) || q ? 'active' : ''}" data-id="\${escapeHtml(cat.id)}">\${arrowSvg}<span>\${escapeHtml(cat.name)}</span>\${locked ? lockSvg : ''}</div><div class="cat-links">\${direct.map((l) => linkRow(l)).join('')}\${subs.map((s) => \`<div class="sub-cat-title" data-id="\${escapeHtml(s.id)}"><span>\${escapeHtml(s.name)}</span>\${s.locked ? lockSvg : ''}</div>\${s.links.map((l) => linkRow(l, 'style="margin-left:8px"')).join('')}\`).join('')}</div></div>\`;
    });
    container.innerHTML = html || \`<div class="empty">\${filter ? '无搜索结果' : '暂无数据'}</div>\`;
  };

  const load = async (force = false) => {
    try {
      if (!force) {
        const cached = (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY];
        if (cached) { allLinks = cached.links || []; allCategories = cached.categories || []; return render(searchInput.value); }
      }
      refreshBtn.classList.add('rotating');
      const res = await fetch(\`\${CONFIG.apiBase}/api/storage\`, { headers: { 'x-auth-password': CONFIG.password } });
      if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
      const data = await res.json();
      allLinks = data.links || []; allCategories = data.categories || [];
      await chrome.storage.local.set({ [CACHE_KEY]: data });
      render(searchInput.value);
    } catch (e) { container.innerHTML = \`<div class="empty" style="color:#ef4444">加载失败: \${escapeHtml(e.message)}</div>\`; }
    finally { refreshBtn.classList.remove('rotating'); }
  };

  load();
  searchInput.addEventListener('input', (e) => render(e.target.value));
  refreshBtn.addEventListener('click', () => load(true));
  chrome.runtime.onMessage.addListener((m) => m.type === 'refresh' && load(true));
});
`;

  return { manifestJson: JSON.stringify(manifestObj, null, 2), backgroundJs, sidebarHtml, sidebarJs };
};
