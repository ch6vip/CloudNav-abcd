export interface ExtensionGeneratorOptions {
  navTitle: string;
  domain: string;
  password: string;
  browserType: 'chrome' | 'firefox';
}

export interface GeneratedExtensionFiles {
  manifestJson: string;
  backgroundJs: string;
  sidebarHtml: string;
  sidebarJs: string;
}

export const generateExtensionFiles = (
  options: ExtensionGeneratorOptions
): GeneratedExtensionFiles => {
  const { navTitle, domain, password, browserType } = options;
  const safeDomain = domain.replace(/\/+$/, '');
  const hostPermission = safeDomain ? `${safeDomain}/*` : 'https://*/*';

  const manifestObj: Record<string, unknown> = {
    manifest_version: 3,
    name: `${navTitle || 'CloudNav'} Pro`,
    version: '7.7',
    minimum_chrome_version: '116',
    description: 'CloudNav - 极速侧边栏与智能收藏',
    permissions: [
      'activeTab',
      'scripting',
      'sidePanel',
      'storage',
      'favicon',
      'contextMenus',
      'notifications',
      'tabs',
    ],
    host_permissions: [hostPermission],
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: '打开侧边栏 (Ctrl+Shift+E)',
    },
    side_panel: {
      default_path: 'sidebar.html',
    },
    icons: {
      '128': 'icon.png',
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: 'Ctrl+Shift+E',
          mac: 'Command+Shift+E',
        },
        description: '打开/关闭 CloudNav 侧边栏',
      },
    },
  };

  if (browserType === 'firefox') {
    manifestObj.browser_specific_settings = {
      gecko: {
        id: 'cloudnav@example.com',
        strict_min_version: '109.0',
      },
    };
  }

  const serializedConfig = `const CONFIG = {\n  apiBase: ${JSON.stringify(safeDomain)},\n  password: ${JSON.stringify(password)}\n};`;

  const backgroundJs = `// background.js - CloudNav Assistant v7.7
${serializedConfig}

let linkCache = [];
let categoryCache = [];

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  refreshCache().then(buildMenus);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.cloudnav_data) {
    refreshCache().then(buildMenus);
  }
});

async function refreshCache() {
  const data = await chrome.storage.local.get('cloudnav_data');
  if (data && data.cloudnav_data) {
    linkCache = data.cloudnav_data.links || [];
    categoryCache = data.cloudnav_data.categories || [];
  }
}

const windowPorts = {};

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'cloudnav_sidebar') return;
  port.onMessage.addListener((msg) => {
    if (msg.type === 'init' && msg.windowId) {
      windowPorts[msg.windowId] = port;
      port.onDisconnect.addListener(() => {
        if (windowPorts[msg.windowId] === port) {
          delete windowPorts[msg.windowId];
        }
      });
    }
  });
});

chrome.action.onClicked.addListener(async (tab) => {
  const windowId = tab.windowId;
  const existingPort = windowPorts[windowId];

  if (existingPort) {
    try {
      existingPort.postMessage({ action: 'close_panel' });
    } catch (e) {
      delete windowPorts[windowId];
      chrome.sidePanel.open({ windowId });
    }
  } else {
    try {
      await chrome.sidePanel.open({ windowId });
    } catch (e) {
      console.error('Failed to open sidebar', e);
    }
  }
});

function buildMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'cloudnav_root',
      title: '⚡ 保存到 CloudNav',
      contexts: ['page', 'link', 'action']
    });

    if (categoryCache.length > 0) {
      const parents = categoryCache.filter((c) => !c.parentId);
      parents.forEach((cat) => {
        const subCats = categoryCache.filter((c) => c.parentId === cat.id);

        if (subCats.length > 0) {
          chrome.contextMenus.create({
            id: \`parent_\${cat.id}\`,
            parentId: 'cloudnav_root',
            title: cat.name,
            contexts: ['page', 'link', 'action']
          });

          chrome.contextMenus.create({
            id: \`save_to_\${cat.id}\`,
            parentId: \`parent_\${cat.id}\`,
            title: \`保存到 \${cat.name}\`,
            contexts: ['page', 'link', 'action']
          });

          chrome.contextMenus.create({
            id: \`sep_\${cat.id}\`,
            parentId: \`parent_\${cat.id}\`,
            type: 'separator',
            contexts: ['page', 'link', 'action']
          });

          subCats.forEach((sub) => {
            chrome.contextMenus.create({
              id: \`save_to_\${sub.id}\`,
              parentId: \`parent_\${cat.id}\`,
              title: sub.name,
              contexts: ['page', 'link', 'action']
            });
          });
        } else {
          chrome.contextMenus.create({
            id: \`save_to_\${cat.id}\`,
            parentId: 'cloudnav_root',
            title: cat.name,
            contexts: ['page', 'link', 'action']
          });
        }
      });
    } else {
      chrome.contextMenus.create({
        id: 'save_to_common',
        parentId: 'cloudnav_root',
        title: '默认分类',
        contexts: ['page', 'link', 'action']
      });
    }
  });
}

function updateMenuTitle(url) {
  if (!url) return;
  const cleanUrl = url.replace(/\\/+$/, '').toLowerCase();
  const exists = linkCache.some((l) => l.url && l.url.replace(/\\/+$/, '').toLowerCase() === cleanUrl);
  const newTitle = exists ? '⚠️ 已存在 - 保存到 CloudNav' : '⚡ 保存到 CloudNav';
  chrome.contextMenus.update('cloudnav_root', { title: newTitle }, () => {
    if (chrome.runtime.lastError) { /* ignore */ }
  });
}

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab && tab.url) updateMenuTitle(tab.url);
  } catch (e) {}
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active && tab.url) {
    updateMenuTitle(tab.url);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (String(info.menuItemId).startsWith('save_to_')) {
    const catId = String(info.menuItemId).replace('save_to_', '');
    const title = tab?.title || '未命名';
    const url = info.linkUrl || tab?.url;
    if (!url) return;
    saveLink(title, url, catId);
  }
});

async function saveLink(title, url, categoryId, icon = '') {
  if (!CONFIG.password) {
    notify('保存失败', '未配置密码，请重新导出插件并填写访问密码。');
    return;
  }

  if (!icon) {
    try {
      const u = new URL(url);
      icon = \`https://t3.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=\${encodeURIComponent(u.origin)}\`;
    } catch (e) {}
  }

  try {
    const res = await fetch(\`\${CONFIG.apiBase}/api/link\`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-auth-password': CONFIG.password
      },
      body: JSON.stringify({
        title: title || '未命名',
        url,
        categoryId,
        icon
      })
    });

    if (res.ok) {
      notify('保存成功', '已保存到 CloudNav');
      chrome.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
      const newLink = { id: String(Date.now()), title, url, categoryId, icon };
      linkCache.unshift(newLink);
      updateMenuTitle(url);
    } else {
      notify('保存失败', \`服务器错误: \${res.status}\`);
    }
  } catch (e) {
    notify('保存失败', '网络请求错误');
  }
}

function notify(title, message) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icon.png',
    title,
    message,
    priority: 1
  });
}
`;

  const sidebarHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    :root {
      --bg: #ffffff;
      --text: #1e293b;
      --border: #e2e8f0;
      --hover: #f1f5f9;
      --accent: #3b82f6;
      --muted: #64748b;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f172a;
        --text: #f1f5f9;
        --border: #334155;
        --hover: #1e293b;
        --accent: #60a5fa;
        --muted: #94a3b8;
      }
    }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); padding-bottom: 20px; width: 100%; box-sizing: border-box; }
    .header { position: sticky; top: 0; padding: 10px 12px; background: var(--bg); border-bottom: 1px solid var(--border); z-index: 10; display: flex; gap: 8px; }
    .search-input { flex: 1; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--hover); color: var(--text); outline: none; box-sizing: border-box; font-size: 13px; }
    .search-input:focus { border-color: var(--accent); }
    .refresh-btn { width: 30px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--border); background: var(--hover); border-radius: 6px; color: var(--muted); cursor: pointer; transition: all 0.2s; }
    .refresh-btn:hover { color: var(--accent); border-color: var(--accent); }
    .refresh-btn:active { transform: scale(0.95); }
    .rotating { animation: spin 1s linear infinite; }
    @keyframes spin { 100% { transform: rotate(360deg); } }
    .content { padding: 4px; }
    .cat-group { margin-bottom: 2px; }
    .cat-header {
      padding: 8px 10px; font-size: 13px; font-weight: 600; color: var(--text);
      cursor: pointer; display: flex; align-items: center; gap: 8px; border-radius: 6px;
      user-select: none; transition: background 0.1s;
    }
    .cat-header:hover { background: var(--hover); }
    .cat-arrow { width: 14px; height: 14px; color: var(--muted); transition: transform 0.2s; }
    .cat-header.active .cat-arrow { transform: rotate(90deg); color: var(--accent); }
    .cat-header .lock-icon { width: 14px; height: 14px; color: #f59e0b; margin-left: auto; }
    .cat-links { display: none; padding-left: 8px; margin-bottom: 8px; }
    .cat-header.active + .cat-links { display: block; }
    .sub-cat-group { margin-top: 8px; margin-bottom: 4px; }
    .sub-cat-title {
      padding: 4px 8px; font-size: 11px; font-weight: 700; color: var(--muted);
      text-transform: uppercase; letter-spacing: 0.05em; display: flex; align-items: center; justify-content: space-between; gap: 4px;
      cursor: pointer;
    }
    .link-item { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; text-decoration: none; color: var(--text); transition: background 0.1s; border-left: 2px solid transparent; }
    .link-item:hover { background: var(--hover); border-left-color: var(--accent); }
    .link-icon { width: 16px; height: 16px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .link-icon img { width: 100%; height: 100%; object-fit: contain; }
    .link-info { min-width: 0; flex: 1; }
    .link-title { font-size: 13px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
    .empty { text-align: center; padding: 20px; color: var(--muted); font-size: 12px; }
    .loading { display: flex; justify-content: center; padding: 40px; color: var(--accent); font-size: 12px; }
    .modal-overlay {
      position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5);
      display: none; align-items: center; justify-content: center; z-index: 100;
      backdrop-filter: blur(2px);
    }
    .modal-overlay.show { display: flex; }
    .modal-content {
      background: var(--bg); padding: 20px; border-radius: 12px;
      width: 240px; border: 1px solid var(--border); box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
    }
    .modal-title { font-size: 14px; font-weight: 600; margin-bottom: 12px; text-align: center; }
    .modal-input {
      width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--border);
      background: var(--hover); color: var(--text); margin-bottom: 12px; box-sizing: border-box;
      outline: none; text-align: center;
    }
    .modal-input:focus { border-color: var(--accent); }
    .modal-btns { display: flex; gap: 8px; }
    .modal-btn { flex: 1; padding: 8px; border-radius: 6px; border: none; font-size: 13px; cursor: pointer; }
    .modal-btn-confirm { background: var(--accent); color: white; }
    .modal-btn-cancel { background: var(--hover); color: var(--text); }
  </style>
</head>
<body>
  <div class="header">
    <input type="text" id="search" class="search-input" placeholder="搜索..." autocomplete="off">
    <button id="refresh" class="refresh-btn" title="同步最新数据">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
    </button>
  </div>
  <div id="content" class="content">
    <div class="loading">初始化...</div>
  </div>
  <div id="auth-modal" class="modal-overlay">
    <div class="modal-content">
      <div id="auth-title" class="modal-title">请输入密码</div>
      <input type="password" id="auth-input" class="modal-input" placeholder="密码">
      <div class="modal-btns">
        <button id="auth-cancel" class="modal-btn modal-btn-cancel">取消</button>
        <button id="auth-confirm" class="modal-btn modal-btn-confirm">确定</button>
      </div>
    </div>
  </div>
  <script src="sidebar.js"></script>
</body>
</html>`;

  const sidebarJs = `${serializedConfig}
const CACHE_KEY = 'cloudnav_data';

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const isSafeUrl = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

let port = null;
try {
  port = chrome.runtime.connect({ name: 'cloudnav_sidebar' });
  chrome.windows.getCurrent((win) => {
    if (win && port) {
      port.postMessage({ type: 'init', windowId: win.id });
    }
  });
  port.onMessage.addListener((msg) => {
    if (msg.action === 'close_panel') {
      window.close();
    }
  });
} catch (e) {
  console.error('Connection failed', e);
}

document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('content');
  const searchInput = document.getElementById('search');
  const refreshBtn = document.getElementById('refresh');

  const authModal = document.getElementById('auth-modal');
  const authTitle = document.getElementById('auth-title');
  const authInput = document.getElementById('auth-input');
  const authCancel = document.getElementById('auth-cancel');
  const authConfirm = document.getElementById('auth-confirm');

  let allLinks = [];
  let allCategories = [];
  const expandedCats = new Set();
  const unlockedCategoryIds = new Set();
  let currentAuthCat = null;

  const getArrowIcon = () =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="cat-arrow"><polyline points="9 18 15 12 9 6"></polyline></svg>';

  const getLockIcon = () =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lock-icon"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';

  const hasCatPassword = (cat) => Boolean(cat && (cat.hasPassword || cat.passwordHash || cat.password));

  const isCategoryLocked = (catId) => {
    const cat = allCategories.find((c) => c.id === catId);
    if (!cat) return false;
    if (hasCatPassword(cat) && !unlockedCategoryIds.has(catId)) return true;
    if (cat.parentId) return isCategoryLocked(cat.parentId);
    return false;
  };

  const getLockedAncestor = (cat) => {
    if (!cat) return null;
    if (hasCatPassword(cat) && !unlockedCategoryIds.has(cat.id)) return cat;
    if (cat.parentId) {
      const parent = allCategories.find((c) => c.id === cat.parentId);
      if (parent) return getLockedAncestor(parent);
    }
    return null;
  };

  const showAuthModal = (cat) => {
    currentAuthCat = cat;
    authTitle.textContent = \`解锁 "\${cat.name}"\`;
    authInput.value = '';
    authModal.classList.add('show');
    authInput.focus();
  };

  const hideAuthModal = () => {
    authModal.classList.remove('show');
    currentAuthCat = null;
  };

  authCancel.onclick = hideAuthModal;
  authConfirm.onclick = async () => {
    if (!currentAuthCat) return;
    const targetCat = currentAuthCat;
    const inputPwd = authInput.value;
    let ok = false;

    try {
      const res = await fetch(\`\${CONFIG.apiBase}/api/storage\`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-password': CONFIG.password
        },
        body: JSON.stringify({
          action: 'verifyCategoryPassword',
          categoryId: targetCat.id,
          password: inputPwd
        })
      });
      if (res.ok) {
        const data = await res.json();
        ok = data.valid === true;
      }
    } catch {
      ok = Boolean(targetCat.password && inputPwd === targetCat.password);
    }

    if (ok) {
      unlockedCategoryIds.add(targetCat.id);
      const isParent = !targetCat.parentId;
      const idToExpand = targetCat.id;
      hideAuthModal();
      render(searchInput.value);
      if (isParent) {
        toggleCat(idToExpand, true);
      }
    } else {
      alert('密码错误');
      authInput.value = '';
      authInput.focus();
    }
  };

  authInput.onkeydown = (e) => {
    if (e.key === 'Enter') authConfirm.onclick();
    if (e.key === 'Escape') hideAuthModal();
  };

  const getFaviconUrl = (pageUrl) => {
    try {
      const url = new URL(chrome.runtime.getURL('/_favicon/'));
      url.searchParams.set('pageUrl', pageUrl);
      url.searchParams.set('size', '32');
      return url.toString();
    } catch {
      return '';
    }
  };

  const toggleCat = (id, forceOpen = false) => {
    const header = document.querySelector(\`.cat-header[data-id="\${CSS.escape(id)}"]\`);
    if (header) {
      if (forceOpen) {
        header.classList.add('active');
        expandedCats.add(id);
      } else {
        header.classList.toggle('active');
        if (header.classList.contains('active')) {
          expandedCats.add(id);
        } else {
          expandedCats.delete(id);
        }
      }
    }
  };

  container.addEventListener('click', (e) => {
    const header = e.target.closest('.cat-header');
    if (header) {
      const catId = header.dataset.id;
      const cat = allCategories.find((c) => c.id === catId);
      if (cat) {
        const lockedAncestor = getLockedAncestor(cat);
        if (lockedAncestor) {
          showAuthModal(lockedAncestor);
          return;
        }
      }
      toggleCat(catId);
      return;
    }

    const subHeader = e.target.closest('.sub-cat-title');
    if (subHeader && subHeader.dataset.id) {
      const subCat = allCategories.find((c) => c.id === subHeader.dataset.id);
      const lockedAncestor = getLockedAncestor(subCat);
      if (lockedAncestor) {
        showAuthModal(lockedAncestor);
        return;
      }
    }

    const linkItem = e.target.closest('.link-item');
    if (linkItem) {
      const url = linkItem.getAttribute('href');
      const link = allLinks.find((l) => l.url === url);
      if (link && isCategoryLocked(link.categoryId)) {
        e.preventDefault();
        const cat = allCategories.find((c) => c.id === link.categoryId);
        const lockedAncestor = getLockedAncestor(cat);
        if (lockedAncestor) showAuthModal(lockedAncestor);
      }
    }
  });

  const renderLinkHtml = (link, extraStyle = '') => {
    if (!isSafeUrl(link.url)) return '';
    const iconSrc = getFaviconUrl(link.url);
    return \`
      <a href="\${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="link-item" \${extraStyle}>
        <div class="link-icon"><img src="\${escapeHtml(iconSrc)}" alt="" /></div>
        <div class="link-info">
          <div class="link-title">\${escapeHtml(link.title)}</div>
        </div>
      </a>
    \`;
  };

  const render = (filter = '') => {
    const q = filter.toLowerCase();
    let html = '';
    let hasContent = false;
    const isSearching = q.length > 0;

    const parents = allCategories.filter((c) => !c.parentId);

    parents.forEach((cat) => {
      const subCats = allCategories.filter((sc) => sc.parentId === cat.id);
      const directLinks = allLinks.filter((l) => l.categoryId === cat.id);
      const isLocked = isCategoryLocked(cat.id);

      const matchesQuery = (l) =>
        !q ||
        (l.title && l.title.toLowerCase().includes(q)) ||
        (l.url && l.url.toLowerCase().includes(q)) ||
        (l.description && l.description.toLowerCase().includes(q));

      const filteredDirectLinks = isLocked ? [] : directLinks.filter(matchesQuery);
      const subCatResults = isLocked
        ? []
        : subCats
            .map((sc) => ({
              ...sc,
              links: isCategoryLocked(sc.id)
                ? []
                : allLinks.filter((l) => l.categoryId === sc.id).filter(matchesQuery)
            }))
            .filter((res) => res.links.length > 0 || (isCategoryLocked(res.id) && !isSearching));

      if (!isLocked && filteredDirectLinks.length === 0 && subCatResults.length === 0) return;
      hasContent = true;

      const isOpen = expandedCats.has(cat.id) || isSearching;
      const activeClass = isOpen ? 'active' : '';

      html += \`
        <div class="cat-group">
          <div class="cat-header \${activeClass}" data-id="\${escapeHtml(cat.id)}">
            \${getArrowIcon()}
            <span>\${escapeHtml(cat.name)}</span>
            \${isLocked ? getLockIcon() : ''}
          </div>
          <div class="cat-links">
      \`;

      filteredDirectLinks.forEach((link) => {
        html += renderLinkHtml(link);
      });

      subCatResults.forEach((sub) => {
        const isSubLocked = isCategoryLocked(sub.id);
        html += \`
          <div class="sub-cat-group">
            <div class="sub-cat-title" data-id="\${escapeHtml(sub.id)}">
              <span>\${escapeHtml(sub.name)}</span>
              \${isSubLocked ? getLockIcon() : ''}
            </div>
            \${isSubLocked ? '' : sub.links.map((l) => renderLinkHtml(l, 'style="margin-left: 8px;"')).join('')}
          </div>
        \`;
      });

      html += '</div></div>';
    });

    if (!hasContent) {
      container.innerHTML = filter
        ? '<div class="empty">无搜索结果</div>'
        : '<div class="empty">暂无数据</div>';
    } else {
      container.innerHTML = html;
    }
  };

  const loadData = async (forceRefresh = false) => {
    try {
      if (!forceRefresh) {
        const cached = await chrome.storage.local.get(CACHE_KEY);
        if (cached[CACHE_KEY]) {
          const data = cached[CACHE_KEY];
          allLinks = data.links || [];
          allCategories = data.categories || [];
          render(searchInput.value);
          return;
        }
      }

      refreshBtn.classList.add('rotating');
      container.innerHTML = '<div class="loading">同步数据中...</div>';

      const res = await fetch(\`\${CONFIG.apiBase}/api/storage\`, {
        headers: { 'x-auth-password': CONFIG.password }
      });

      if (!res.ok) throw new Error(\`HTTP \${res.status}\`);

      const data = await res.json();
      allLinks = data.links || [];
      allCategories = data.categories || [];

      await chrome.storage.local.set({ [CACHE_KEY]: data });
      render(searchInput.value);
    } catch (e) {
      container.innerHTML = \`<div class="empty" style="color:#ef4444">加载失败: \${escapeHtml(e.message)}<br>请点击右上角刷新</div>\`;
    } finally {
      refreshBtn.classList.remove('rotating');
    }
  };

  loadData();

  searchInput.addEventListener('input', (e) => render(e.target.value));
  refreshBtn.addEventListener('click', () => loadData(true));

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'refresh') {
      loadData(true);
    }
  });
});
`;

  return {
    manifestJson: JSON.stringify(manifestObj, null, 2),
    backgroundJs,
    sidebarHtml,
    sidebarJs,
  };
};
