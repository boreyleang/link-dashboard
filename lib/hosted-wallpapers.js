/**
 * GitHub / self-hosted wallpaper & slideshow service (pure + injectable adapters).
 * Fetches wallpaper lists from:
 *  1) A direct JSON endpoint URL (e.g. https://my-host.com/wallpapers.json), or
 *  2) A GitHub repository folder (tries `<folder>/index.json` via raw.githubusercontent.com
 *     first for zero rate limits, then falls back to GitHub Contents API).
 */
import { normalizeSlideshowSeconds } from './anime-wallpapers.js';

export const HOSTED_SLIDESHOW_KEY = 'linkDashboard_hostedSlideshow';
export const HOSTED_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min so new git pushes appear quickly
export const DEFAULT_HOSTED_REPO = 'boreyleang/link-dashboard';
export const DEFAULT_HOSTED_BRANCH = 'main';
export const DEFAULT_HOSTED_PATH = 'wallpapers';

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif)$/i;

export function isImageFilename(name) {
  return IMAGE_EXT_RE.test(String(name || '').trim());
}

/**
 * Parse a hosted source input into either a custom JSON URL or a GitHub repo config.
 * @param {{ repo?: string, branch?: string, path?: string }} opts
 */
export function parseHostedSource(opts = {}) {
  const rawRepo = String(opts.repo ?? DEFAULT_HOSTED_REPO).trim();
  const branch = String(opts.branch ?? DEFAULT_HOSTED_BRANCH).trim() || DEFAULT_HOSTED_BRANCH;
  const folder = String(opts.path ?? DEFAULT_HOSTED_PATH)
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (/^https?:\/\//i.test(rawRepo) && !/^https?:\/\/github\.com\//i.test(rawRepo)) {
    return { type: 'json-url', url: rawRepo, key: rawRepo };
  }

  const normalizedRepo = rawRepo
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const [owner, repo] = normalizedRepo.split('/');
  if (!owner || !repo) {
    throw new Error('Enter GitHub repo as "owner/repo" or an https:// JSON URL');
  }

  return {
    type: 'github',
    owner,
    repo,
    branch,
    folder,
    key: `${owner}/${repo}@${branch}/${folder}`,
  };
}

function buildRawGitHubUrl(owner, repo, branch, filePath) {
  const cleanPath = String(filePath || '')
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${cleanPath}`;
}

/**
 * Normalize an index JSON payload (`Array` or `{ images: Array }`) into slide records.
 */
export function normalizeHostedIndexPayload(data, source) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.images) ? data.images : [];
  const out = [];
  const seen = new Set();

  for (const entry of list) {
    const rawUrl = typeof entry === 'string' ? entry : (entry?.url || entry?.download_url || '');
    const rawPath = typeof entry === 'object' && entry ? String(entry.path || '') : '';
    let url = String(rawUrl || '').trim();

    if (!url && rawPath && source?.type === 'github') {
      const cleanRel = rawPath.replace(/^\.?\//, '');
      const joined = source.folder && !cleanRel.startsWith(`${source.folder}/`)
        ? `${source.folder}/${cleanRel}`
        : cleanRel;
      url = buildRawGitHubUrl(source.owner, source.repo, source.branch, joined);
    } else if (url && !/^https?:\/\//i.test(url) && source?.type === 'github') {
      const cleanRel = url.replace(/^\.?\//, '');
      const joined = source.folder && !cleanRel.startsWith(`${source.folder}/`)
        ? `${source.folder}/${cleanRel}`
        : cleanRel;
      url = buildRawGitHubUrl(source.owner, source.repo, source.branch, joined);
    }

    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const name = typeof entry === 'object' && entry?.name
      ? String(entry.name)
      : url.split('/').pop()?.split('?')[0] || 'Wallpaper';
    const category = typeof entry === 'object' && entry?.category
      ? String(entry.category).trim()
      : '';

    out.push({
      url,
      name,
      title: name,
      category,
      source: source?.type === 'json-url' ? 'custom-host' : 'github',
    });
  }

  return out;
}

async function fetchGitHubContentsList(source, fetchImpl) {
  const basePath = source.folder ? `/${source.folder}` : '';
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/contents${basePath}?ref=${encodeURIComponent(source.branch)}`;
  const res = await fetchImpl(apiUrl, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Folder "${source.folder || '/'}" not found in ${source.owner}/${source.repo}`);
    }
    throw new Error(`GitHub API error (${res.status})`);
  }
  const items = await res.json();
  if (!Array.isArray(items)) return [];

  const slides = [];
  const subdirs = [];

  for (const item of items) {
    if (item?.type === 'file' && isImageFilename(item.name)) {
      const url = item.download_url || buildRawGitHubUrl(source.owner, source.repo, source.branch, item.path);
      slides.push({
        url,
        name: item.name,
        title: item.name,
        category: '',
        source: 'github',
      });
    } else if (item?.type === 'dir') {
      subdirs.push(item);
    }
  }

  // Scan 1-level subfolders (up to 10) for category-organized images
  for (const dir of subdirs.slice(0, 10)) {
    try {
      const subUrl = `https://api.github.com/repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/contents/${dir.path}?ref=${encodeURIComponent(source.branch)}`;
      const subRes = await fetchImpl(subUrl, { headers: { Accept: 'application/vnd.github+json' } });
      if (!subRes.ok) continue;
      const subItems = await subRes.json();
      if (!Array.isArray(subItems)) continue;
      for (const item of subItems) {
        if (item?.type === 'file' && isImageFilename(item.name)) {
          const url = item.download_url || buildRawGitHubUrl(source.owner, source.repo, source.branch, item.path);
          slides.push({
            url,
            name: item.name,
            title: item.name,
            category: dir.name,
            source: 'github',
          });
        }
      }
    } catch {
      // skip failing subfolder
    }
  }

  return slides;
}

/**
 * Fetch hosted wallpapers from either a direct JSON URL or a GitHub repo folder.
 * For GitHub repos, tries `<folder>/index.json` first (no API rate limit), then
 * falls back to the GitHub Contents API if `index.json` is absent or empty.
 */
export async function fetchHostedWallpapers(opts = {}, fetchImpl = globalThis.fetch) {
  const source = parseHostedSource(opts);

  if (source.type === 'json-url') {
    const res = await fetchImpl(source.url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Host fetch failed (${res.status})`);
    const data = await res.json();
    return normalizeHostedIndexPayload(data, source);
  }

  // 1. Try <folder>/index.json via raw.githubusercontent.com
  const indexRel = source.folder ? `${source.folder}/index.json` : 'index.json';
  const indexUrl = buildRawGitHubUrl(source.owner, source.repo, source.branch, indexRel);
  try {
    const res = await fetchImpl(indexUrl, { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      const parsed = normalizeHostedIndexPayload(data, source);
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Fall back to GitHub Contents API
  }

  // 2. Fallback: GitHub Contents API
  return fetchGitHubContentsList(source, fetchImpl);
}

function defaultStorageAdapter() {
  return {
    async read() {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const res = await chrome.storage.local.get(HOSTED_SLIDESHOW_KEY);
        return res[HOSTED_SLIDESHOW_KEY] ?? null;
      }
      try {
        const raw = localStorage.getItem(HOSTED_SLIDESHOW_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async write(value) {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [HOSTED_SLIDESHOW_KEY]: value });
        return;
      }
      localStorage.setItem(HOSTED_SLIDESHOW_KEY, JSON.stringify(value));
    },
  };
}

/**
 * Create a hosted-wallpapers cache + category filter + rotation controller.
 */
export function createHostedSlideshowStore(deps = {}) {
  const storage = deps.storage || defaultStorageAdapter();
  const fetchFn = deps.fetchSlidesFn || ((opts) => fetchHostedWallpapers(opts, deps.fetchImpl));

  let data = {
    sourceKey: '',
    category: 'all',
    fetchedAt: 0,
    index: 0,
    lastRotatedAt: 0,
    slides: [],
  };

  async function load() {
    const saved = await storage.read();
    if (saved && typeof saved === 'object') {
      data = {
        sourceKey: String(saved.sourceKey || ''),
        category: String(saved.category || 'all'),
        fetchedAt: Number(saved.fetchedAt) || 0,
        index: Number(saved.index) || 0,
        lastRotatedAt: Number(saved.lastRotatedAt) || 0,
        slides: Array.isArray(saved.slides) ? saved.slides : [],
      };
    }
    return data;
  }

  async function save() {
    await storage.write(data);
  }

  function getCategories() {
    const cats = new Set();
    for (const slide of data.slides) {
      if (slide.category) cats.add(slide.category);
    }
    return [...cats].sort((a, b) => a.localeCompare(b));
  }

  function getVisibleSlides(category = data.category) {
    const clean = String(category || 'all').trim();
    if (!clean || clean === 'all') return data.slides;
    const filtered = data.slides.filter(
      (s) => (s.category || '').toLowerCase() === clean.toLowerCase(),
    );
    return filtered.length ? filtered : data.slides;
  }

  function getCurrentSlide(category = data.category) {
    const visible = getVisibleSlides(category);
    if (!visible.length) return null;
    const idx = ((data.index % visible.length) + visible.length) % visible.length;
    return visible[idx] || null;
  }

  function getNextSlide(category = data.category) {
    const visible = getVisibleSlides(category);
    if (visible.length < 2) return null;
    const idx = ((data.index + 1) % visible.length + visible.length) % visible.length;
    return visible[idx] || null;
  }

  async function advance(category = data.category) {
    const visible = getVisibleSlides(category);
    if (!visible.length) return null;
    data.index = (data.index + 1) % visible.length;
    data.lastRotatedAt = Date.now();
    await save();
    return getCurrentSlide(category);
  }

  async function setCategory(category) {
    const next = String(category || 'all').trim() || 'all';
    if (data.category !== next) {
      data.category = next;
      data.index = 0;
      await save();
    }
    return getVisibleSlides(next);
  }

  async function ensureSlides(sourceOpts = {}, { force = false, category = 'all' } = {}) {
    const parsed = parseHostedSource(sourceOpts);
    const sameSource = data.sourceKey === parsed.key;
    const expired = Date.now() - data.fetchedAt > HOSTED_CACHE_TTL_MS;

    if (!force && sameSource && data.slides.length > 0 && !expired) {
      if (category && data.category !== category) {
        await setCategory(category);
      }
      return getVisibleSlides(category);
    }

    const slides = await fetchFn(sourceOpts);
    data = {
      sourceKey: parsed.key,
      category: String(category || 'all').trim() || 'all',
      fetchedAt: Date.now(),
      index: 0,
      lastRotatedAt: Date.now(),
      slides,
    };
    await save();
    return getVisibleSlides(data.category);
  }

  function shouldRotateOnLoad(playback, intervalSec, now = Date.now()) {
    const visible = getVisibleSlides();
    if (playback !== 'slideshow' || visible.length < 2) return false;
    const ms = normalizeSlideshowSeconds(intervalSec) * 1000;
    return now - data.lastRotatedAt >= ms;
  }

  return {
    load,
    save,
    getData: () => data,
    getCategories,
    getVisibleSlides,
    getCurrentSlide,
    getNextSlide,
    advance,
    setCategory,
    ensureSlides,
    shouldRotateOnLoad,
  };
}

export const hostedSlideshowStore = createHostedSlideshowStore();
