import { boardShares, createDefaultLayout, migrateLayout, validateLayout } from './layout-config.mjs';

const cacheKey = new URL('./data/layout.json', import.meta.url).pathname + '#cached-v1';
const refreshInterval = 12000;
const screen = document.querySelector('.screen');
const boards = screen?.querySelector('.boards');

if (screen && boards) {
  connectHomeLayout(screen, boards);
}

function connectHomeLayout(screen, boards) {
  const panels = {
    schedule: boards.querySelector('.schedule-panel'),
    homework: boards.querySelector('.homework-panel'),
    notices: boards.querySelector('.notices-panel'),
  };
  const widthProperties = ['--board-first-share', '--board-second-share', '--board-third-share'];
  const previewPaths = new Set(["/math-feedback-studio/lixing-classroom/manage/layout/", "/math-feedback-studio/lixing-classroom/manage/layout/index.html"]);
  const query = new URLSearchParams(window.location.search);
  const previewRequested = query.get('layout-preview') === '1' || query.get('layoutPreview') === '1';
  let receivedDraft = false;
  let loading = false;
  let pendingUpdate = false;
  let published = loadCachedLayout();

  function applyLayout(layout) {
    const focused = document.activeElement;
    screen.dataset.layoutDensity = layout.density;
    screen.dataset.layoutMotto = layout.mottoSize;
    screen.dataset.layoutFrost = layout.frost;

    const shares = boardShares(layout);
    layout.order.forEach((id, index) => boards.style.setProperty(widthProperties[index], `${shares[id]}fr`));
    orderChildren(boards, layout.order.map(id => panels[id]));

    if (focused instanceof HTMLElement && boards.contains(focused) && focused !== document.activeElement) {
      focused.focus({ preventScroll: true });
    }
  }

  function trustedPreviewParent() {
    if (!previewRequested || window.parent === window) return false;
    try {
      return window.parent.location.origin === window.location.origin
        && previewPaths.has(window.parent.location.pathname);
    } catch {
      return false;
    }
  }

  function receivePreview(event) {
    if (event.origin !== window.location.origin || event.source !== window.parent || !trustedPreviewParent()) return;
    if (event.data?.type !== 'lixing:layout-preview') return;
    try {
      applyLayout(validateLayout(event.data.layout));
      receivedDraft = true;
    } catch {
      // A malformed draft must leave the last valid view visible.
    }
  }

  async function refreshLayout() {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch(new URL('./data/layout.json', import.meta.url), {
        cache: 'no-cache',
        headers: published.etag ? { 'If-None-Match': published.etag } : {},
        signal: AbortSignal.timeout(9000),
      });
      if (response.status === 304 || !response.ok) return;

      const data = await response.json();
      published = readPublishedLayout({ ...data, etag: response.headers.get('ETag') || '' });
      saveCachedLayout(published);
      if (!receivedDraft) applyLayout(published.layout);
    } catch {
      // Keep the last published layout during outages and invalid responses.
    } finally {
      loading = false;
      if (pendingUpdate) {
        pendingUpdate = false;
        refreshLayout();
      }
    }
  }

  applyLayout(published.layout);
  if (trustedPreviewParent()) {
    window.addEventListener('message', receivePreview);
    window.parent.postMessage({ type: 'lixing:layout-preview-ready' }, window.location.origin);
  }
  document.addEventListener('lixing:update:layout', () => {
    if (loading) pendingUpdate = true;
    else refreshLayout();
  });
  refreshLayout();
  window.setInterval(refreshLayout, refreshInterval);
  window.addEventListener('online', refreshLayout);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshLayout();
  });
}

function orderChildren(parent, elements) {
  let next = parent.firstElementChild;
  for (const child of elements) {
    if (!child) continue;
    if (child === next) next = next.nextElementSibling;
    else if (parent.moveBefore) parent.moveBefore(child, next);
    else parent.insertBefore(child, next);
  }
}

function readPublishedLayout(record) {
  if (!Number.isSafeInteger(record?.revision) || record.revision < 0) throw new TypeError('Invalid layout revision');
  return {
    revision: record.revision,
    layout: migrateLayout(record.layout),
    etag: typeof record.etag === 'string' ? record.etag : '',
  };
}

function loadCachedLayout() {
  try {
    return readPublishedLayout(JSON.parse(window.localStorage.getItem(cacheKey)));
  } catch {
    return { layout: createDefaultLayout(), etag: '' };
  }
}

function saveCachedLayout(record) {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(record));
  } catch {
    // The layout still works for the current page when storage is unavailable.
  }
}
