/**
 * GitHub / self-hosted wallpaper & slideshow service (pure + injectable adapters).
 * Fetches wallpaper lists from:
 *  1) A direct JSON endpoint URL (e.g. https://my-host.com/wallpapers.json), or
 *  2) A GitHub repository folder (tries `<folder>/index.json` via raw.githubusercontent.com
 *     first for zero rate limits, then falls back to GitHub Contents API).
 */
export const MIN_SLIDESHOW_SECONDS = 3;
export const MAX_SLIDESHOW_SECONDS = 3600;
export const DEFAULT_SLIDESHOW_SECONDS = 15;

/**
 * Clamp slideshow interval in seconds to a safe range.
 */
export function normalizeSlideshowSeconds(sec) {
  const num = Number(sec);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_SLIDESHOW_SECONDS;
  return Math.max(MIN_SLIDESHOW_SECONDS, Math.min(MAX_SLIDESHOW_SECONDS, Math.round(num)));
}

export const HOSTED_SLIDESHOW_KEY = 'linkDashboard_hostedSlideshow';
export const HOSTED_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min so new git pushes appear quickly
export const DEFAULT_HOSTED_REPO = 'boreyleang/link-dashboard';
export const DEFAULT_HOSTED_BRANCH = 'main';
export const DEFAULT_HOSTED_PATH = 'wallpapers';

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif)$/i;
const MAX_CONTENTS_DEPTH = 4;
const MAX_CONTENTS_DIRS = 30;

export function isImageFilename(name) {
  return IMAGE_EXT_RE.test(String(name || '').trim());
}

/**
 * Parse `[series_name]__[image_name].ext` filenames (split by double underscore `__`).
 * Example: "one_piece__luffy_standing.jpg" -> { seriesSlug: "one_piece", title: "Luffy Standing" }.
 */
export function parseHostedImageFilename(filename) {
  const base = String(filename || '').trim().split('/').pop()?.split('?')[0] || '';
  const stem = base.replace(/\.[^.]+$/, '');
  const sepIdx = stem.indexOf('__');
  if (sepIdx > 0) {
    const seriesSlug = stem.slice(0, sepIdx).trim().replace(/^\/+|\/+$/g, '');
    const photoSlug = stem.slice(sepIdx + 2).trim();
    if (seriesSlug) {
      return {
        seriesSlug,
        photoSlug,
        title: formatHostedSegmentLabel(photoSlug || seriesSlug) || base,
      };
    }
  }
  return {
    seriesSlug: '',
    photoSlug: stem,
    title: formatHostedSegmentLabel(stem) || base,
  };
}

/**
 * Extract the category path from a file path relative to the wallpapers folder,
 * combining folder path and optional `[series]__[image]` filename prefix.
 * Examples:
 *  - "anime/one_piece__luffy.jpg" -> "anime/one_piece"
 *  - "anime/one_piece/01.jpg" -> "anime/one_piece"
 *  - "nature/fuji.jpg" -> "nature"
 *  - "01.jpg" -> ""
 */
export function categoryFromRelativePath(relPath, rootFolder = '') {
  let clean = String(relPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^\/+/, '');
  const cleanRoot = String(rootFolder || '').trim().replace(/^\/+|\/+$/g, '');
  if (cleanRoot && clean.startsWith(`${cleanRoot}/`)) {
    clean = clean.slice(cleanRoot.length + 1);
  }
  const parts = clean.split('/').filter(Boolean);
  if (!parts.length) return '';

  const filename = parts[parts.length - 1];
  const folderParts = parts.slice(0, -1);
  const { seriesSlug } = parseHostedImageFilename(filename);

  if (seriesSlug) {
    const lastFolder = folderParts[folderParts.length - 1] || '';
    if (lastFolder.toLowerCase() !== seriesSlug.toLowerCase()) {
      folderParts.push(seriesSlug);
    }
  }

  return folderParts.join('/');
}

export function formatHostedSegmentLabel(segment) {
  return String(segment || '')
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getHostedSlideLabel(slide) {
  const category = String(slide?.category || '').trim();
  if (category) {
    const leaf = category.split('/').filter(Boolean).pop() || category;
    return formatHostedSegmentLabel(leaf);
  }
  return slide?.name || 'My GitHub';
}

export function matchesHostedCategory(slideCategory, selectedCategory) {
  const filter = String(selectedCategory || 'all').trim().toLowerCase();
  if (!filter || filter === 'all') return true;
  const cat = String(slideCategory || '').trim().toLowerCase();
  return cat === filter || cat.startsWith(`${filter}/`);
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

function buildHostedSlide({ url, name, category = '', source = 'github', title = '' }) {
  const cleanName = String(name || '').trim() || url.split('/').pop()?.split('?')[0] || 'Wallpaper';
  const parsedName = parseHostedImageFilename(cleanName);
  return {
    url,
    name: cleanName,
    title: String(title || '').trim() || parsedName.title || cleanName,
    category: String(category || '').trim().replace(/^\/+|\/+$/g, ''),
    source,
  };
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
    const explicitCategory = typeof entry === 'object' && entry?.category
      ? String(entry.category).trim().replace(/^\/+|\/+$/g, '')
      : '';
    const inferredPath = rawPath || (typeof entry === 'string' && !/^https?:\/\//i.test(entry) ? entry : name);
    const category = explicitCategory || categoryFromRelativePath(inferredPath, source?.folder);
    const explicitTitle = typeof entry === 'object' && entry?.title ? String(entry.title) : '';

    out.push(buildHostedSlide({
      url,
      name,
      title: explicitTitle,
      category,
      source: source?.type === 'json-url' ? 'custom-host' : 'github',
    }));
  }

  return out;
}

async function fetchGitHubTreeList(source, fetchImpl) {
  const treeUrl = `https://api.github.com/repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/git/trees/${encodeURIComponent(source.branch)}?recursive=1`;
  const res = await fetchImpl(treeUrl, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const payload = await res.json();
  if (!Array.isArray(payload?.tree) || payload.truncated) return null;

  const prefix = source.folder ? `${source.folder}/` : '';
  const slides = [];
  for (const item of payload.tree) {
    if (item?.type !== 'blob' || typeof item.path !== 'string') continue;
    if (prefix && !item.path.startsWith(prefix)) continue;
    if (!isImageFilename(item.path)) continue;
    const relPath = prefix ? item.path.slice(prefix.length) : item.path;
    const name = relPath.split('/').pop() || 'Wallpaper';
    slides.push(buildHostedSlide({
      url: buildRawGitHubUrl(source.owner, source.repo, source.branch, item.path),
      name,
      category: categoryFromRelativePath(relPath),
      source: 'github',
    }));
  }
  return slides;
}

async function fetchGitHubContentsList(source, fetchImpl) {
  const slides = [];
  const queue = [{ apiPath: source.folder || '', relPrefix: '', depth: 0 }];
  let scannedDirs = 0;

  while (queue.length > 0 && scannedDirs < MAX_CONTENTS_DIRS) {
    const current = queue.shift();
    scannedDirs += 1;
    const pathSegment = current.apiPath
      ? `/${current.apiPath.split('/').map((s) => encodeURIComponent(s)).join('/')}`
      : '';
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/contents${pathSegment}?ref=${encodeURIComponent(source.branch)}`;

    let items;
    try {
      const res = await fetchImpl(apiUrl, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) {
        if (current.depth === 0) {
          if (res.status === 404) {
            throw new Error(`Folder "${source.folder || '/'}" not found in ${source.owner}/${source.repo}`);
          }
          throw new Error(`GitHub API error (${res.status})`);
        }
        continue;
      }
      items = await res.json();
    } catch (err) {
      if (current.depth === 0) throw err;
      continue;
    }

    if (!Array.isArray(items)) continue;

    for (const item of items) {
      if (item?.type === 'file' && isImageFilename(item.name)) {
        const url = item.download_url || buildRawGitHubUrl(source.owner, source.repo, source.branch, item.path);
        const relFilePath = current.relPrefix ? `${current.relPrefix}/${item.name}` : item.name;
        slides.push(buildHostedSlide({
          url,
          name: item.name,
          category: categoryFromRelativePath(relFilePath),
          source: 'github',
        }));
      } else if (item?.type === 'dir' && current.depth + 1 < MAX_CONTENTS_DEPTH) {
        const nextRel = current.relPrefix ? `${current.relPrefix}/${item.name}` : item.name;
        queue.push({ apiPath: item.path, relPrefix: nextRel, depth: current.depth + 1 });
      }
    }
  }

  return slides;
}

/**
 * Fetch hosted wallpapers from either a direct JSON URL or a GitHub repo folder.
 * For GitHub repos, tries `<folder>/index.json` first (no API rate limit), then
 * falls back to Git Trees API (1 call, arbitrary subfolder depth) or recursive Contents API.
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
    // Fall back to GitHub API
  }

  // 2. Fallback: single-call recursive Git Trees API (handles arbitrary nested folders like anime/one_piece/)
  try {
    const treeSlides = await fetchGitHubTreeList(source, fetchImpl);
    if (Array.isArray(treeSlides) && treeSlides.length > 0) {
      return treeSlides;
    }
  } catch {
    // Fall back to recursive Contents API
  }

  // 3. Final fallback: recursive GitHub Contents API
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
      if (!slide.category) continue;
      const parts = slide.category.split('/').filter(Boolean);
      for (let i = 1; i <= parts.length; i += 1) {
        cats.add(parts.slice(0, i).join('/'));
      }
    }
    return [...cats].sort((a, b) => a.localeCompare(b));
  }

  function getCategoryOptions() {
    const paths = getCategories();
    const hasChildren = new Set();
    for (const p of paths) {
      const idx = p.lastIndexOf('/');
      if (idx > 0) hasChildren.add(p.slice(0, idx));
    }

    return paths.map((value) => {
      const parts = value.split('/');
      const depth = parts.length - 1;
      const leaf = parts[parts.length - 1];
      const count = data.slides.filter((s) => matchesHostedCategory(s.category, value)).length;
      const isParent = hasChildren.has(value);
      const formattedLeaf = formatHostedSegmentLabel(leaf);
      const indent = depth > 0 ? `${'  '.repeat(depth)}└ ` : '';
      const displayLabel = isParent
        ? `${indent}${formattedLeaf} (all) · ${count}`
        : `${indent}${formattedLeaf} · ${count}`;
      return { value, count, depth, isParent, displayLabel };
    });
  }

  function getVisibleSlides(category = data.category) {
    const clean = String(category || 'all').trim();
    if (!clean || clean === 'all') return data.slides;
    const filtered = data.slides.filter((s) => matchesHostedCategory(s.category, clean));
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

  async function advance(category = data.category, { random = false, rng = Math.random } = {}) {
    const visible = getVisibleSlides(category);
    if (!visible.length) return null;
    if (random && visible.length > 1) {
      const current = ((data.index % visible.length) + visible.length) % visible.length;
      const offset = 1 + Math.floor(rng() * (visible.length - 1));
      data.index = (current + offset) % visible.length;
    } else {
      data.index = (data.index + 1) % visible.length;
    }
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

  async function ensureSlides(sourceOpts = {}, { force = false, category = 'all', randomStart = false, rng = Math.random } = {}) {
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
    const targetCategory = String(category || 'all').trim() || 'all';
    data = {
      sourceKey: parsed.key,
      category: targetCategory,
      fetchedAt: Date.now(),
      index: 0,
      lastRotatedAt: Date.now(),
      slides,
    };
    const visible = getVisibleSlides(targetCategory);
    if (randomStart && visible.length > 1) {
      data.index = Math.floor(rng() * visible.length);
    }
    await save();
    return visible;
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
    getCategoryOptions,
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
