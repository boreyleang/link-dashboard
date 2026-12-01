/**
 * Cached icon images manager UI (view cached images, clear 1, or clear all)
 * and summary controls inside the Customize modal.
 */
import { formatBytes } from '../../lib/image-cache.js';
import { faviconFromUrl, hostnameLabel } from '../../lib/url.js';

export function createImageCacheModel(ctx) {
  const { els, state, imageCache, grid, recent, toast } = ctx;

  function buildUrlTitleMap() {
    const map = new Map();
    const all = [...(state.getShortcuts() || []), ...(state.getArchived() || [])];
    for (const item of all) {
      const effectiveUrl = String(item.icon || '').trim() || (item.url ? faviconFromUrl(item.url) : '');
      if (effectiveUrl && !map.has(effectiveUrl)) {
        map.set(effectiveUrl, item.title || hostnameLabel(item.url));
      }
      if (item.url) {
        const fav = faviconFromUrl(item.url);
        if (fav && !map.has(fav)) {
          map.set(fav, item.title || hostnameLabel(item.url));
        }
      }
    }
    return map;
  }

  function formatSummary(count, totalBytes) {
    if (!count) return 'No cached images';
    return `${count} cached image${count !== 1 ? 's' : ''} · ${formatBytes(totalBytes)}`;
  }

  function updateSettingsSummary() {
    const { count, totalBytes } = imageCache.getCacheStats();
    const text = formatSummary(count, totalBytes);
    if (els.settingsImageCacheSummary) {
      els.settingsImageCacheSummary.textContent = text;
    }
    if (els.btnClearAllImageCache) {
      els.btnClearAllImageCache.disabled = count === 0;
    }
    if (els.imageCacheModalSummary) {
      els.imageCacheModalSummary.textContent = text;
    }
    if (els.btnImageCacheClearAll) {
      els.btnImageCacheClearAll.disabled = count === 0;
    }
  }

  function refreshViewsAfterClear() {
    updateSettingsSummary();
    if (els.imageCacheModal?.open) {
      renderList();
    }
    grid.render({ autoCache: false });
    recent?.render({ autoCache: false });
  }

  async function clearOne(url) {
    const removed = await imageCache.removeCachedImage(url);
    if (!removed) return;
    refreshViewsAfterClear();
    toast.show('Cleared cached image — using URL');
  }

  async function clearAll() {
    const count = await imageCache.clearAllCachedImages();
    refreshViewsAfterClear();
    if (count > 0) {
      toast.show(`Cleared ${count} cached image${count !== 1 ? 's' : ''}`);
    } else {
      toast.show('Image cache is already empty');
    }
  }

  function renderList() {
    updateSettingsSummary();
    const items = imageCache.listCachedImages();
    els.imageCacheList.innerHTML = '';
    els.imageCacheEmpty.hidden = items.length > 0;
    if (!items.length) return;

    const titleMap = buildUrlTitleMap();

    for (const entry of items) {
      const li = document.createElement('li');
      li.className = 'backup-item image-cache-item';

      const thumb = document.createElement('img');
      thumb.className = 'image-cache-thumb';
      thumb.alt = '';
      thumb.src = entry.dataUrl;

      const info = document.createElement('div');
      info.className = 'backup-item-info';

      const title = document.createElement('div');
      title.className = 'backup-item-date';
      title.textContent = titleMap.get(entry.url) || hostnameLabel(entry.url);

      const meta = document.createElement('div');
      meta.className = 'backup-item-meta';
      const dateText = entry.cachedAt
        ? new Date(entry.cachedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : '';
      meta.textContent = [formatBytes(entry.bytes), dateText, entry.url].filter(Boolean).join(' · ');
      meta.title = entry.url;

      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'backup-item-actions';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-danger btn-sm';
      clearBtn.textContent = 'Clear';
      clearBtn.title = `Clear cached image for ${title.textContent}`;
      clearBtn.addEventListener('click', () => clearOne(entry.url));

      actions.appendChild(clearBtn);
      li.append(thumb, info, actions);
      els.imageCacheList.appendChild(li);
    }
  }

  function open() {
    renderList();
    els.imageCacheModal.showModal();
  }

  function init() {
    updateSettingsSummary();
    els.btnManageImageCache?.addEventListener('click', open);
    els.btnClearAllImageCache?.addEventListener('click', clearAll);
    els.imageCacheModalClose?.addEventListener('click', () => els.imageCacheModal.close());
    els.btnImageCacheClose?.addEventListener('click', () => els.imageCacheModal.close());
    els.btnImageCacheClearAll?.addEventListener('click', clearAll);
  }

  return { init, open, renderList, updateSettingsSummary, clearOne, clearAll };
}
