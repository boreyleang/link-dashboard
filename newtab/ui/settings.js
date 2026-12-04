/**
 * Settings (Customize) modal + applying settings to the DOM, panel visibility,
 * background photo picker, and reset-to-defaults.
 */
import { fileToBackgroundDataUrl } from '../../lib/icons.js';
import { createBackup } from '../../lib/backup.js';
import { syncClient } from '../../lib/sync.js';
import { formatBytes } from '../../lib/image-cache.js';
import {
  DEFAULT_HOSTED_REPO,
  normalizeSlideshowSeconds,
} from '../../lib/hosted-wallpapers.js';
import { resolveBackgroundMode } from './slideshow.js';
import {
  BG_DARK,
  BG_PRESETS,
  BG_GRADIENTS,
  findGradientPreset,
  resolveBackgroundGradient,
  normalizeHex,
  contrastPaletteForBackground,
} from '../../lib/theme.js';
import { toColorInput, setActiveTab } from '../core/dom.js';

const BG_MODES = new Set(['none', 'url', 'upload', 'anime']);

export function createSettingsModel(ctx) {
  const { els, state, grid, toast, bookmarks } = ctx;

  let bgMode = 'none';
  let selectedBgGradient = 'auto';

  /** Apply background + opposite-contrast text/UI colors for readability. */
  function applyContrastFromBackground(bg, gradientSetting = 'auto', hasPhoto = false) {
    const palette = contrastPaletteForBackground(bg);
    const gradientCss = resolveBackgroundGradient(palette.bg, gradientSetting);
    const root = document.documentElement;
    root.style.setProperty('--bg', palette.bg);
    root.style.setProperty('--bg-gradient', gradientCss);
    root.style.setProperty('--text', palette.text);
    root.style.setProperty('--text-muted', palette.textMuted);

    // Strengthen glass card contrast when sitting over a photo/slideshow.
    if (hasPhoto) {
      root.style.setProperty(
        '--bg-elevated',
        palette.isLight ? 'rgba(255, 255, 255, 0.80)' : 'rgba(12, 16, 32, 0.66)',
      );
      root.style.setProperty(
        '--bg-elevated-hover',
        palette.isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(20, 26, 48, 0.82)',
      );
      root.style.setProperty(
        '--border',
        palette.isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)',
      );
    } else {
      root.style.setProperty('--bg-elevated', palette.bgElevated);
      root.style.setProperty('--bg-elevated-hover', palette.bgElevatedHover);
      root.style.setProperty('--border', palette.border);
    }

    root.style.setProperty('--shadow', palette.shadow);
    root.style.colorScheme = palette.colorScheme;
    document.body.style.backgroundColor = palette.bg;

    // Keep data-theme in sync so light-only CSS rules (modals, tiles) match text.
    if (palette.isLight) {
      root.setAttribute('data-theme', 'light');
      if (els.themeIcon) {
        els.themeIcon.textContent = '☀️';
        els.btnTheme.title = 'Switch to dark theme';
      }
    } else {
      root.removeAttribute('data-theme');
      if (els.themeIcon) {
        els.themeIcon.textContent = '🌙';
        els.btnTheme.title = 'Switch to light theme';
      }
    }
    return palette;
  }

  function apply(settings) {
    const bg = normalizeHex(settings.backgroundColor) || BG_DARK;
    const gradientSetting = settings.backgroundGradient || 'auto';
    const activeBgMode = resolveBackgroundMode(settings);
    const hasPhoto = activeBgMode === 'anime' || Boolean(settings.backgroundImage);
    applyContrastFromBackground(bg, gradientSetting, hasPhoto);
    if (activeBgMode === 'anime') {
      const currentSlide = ctx.slideshow?.getCurrentSlide?.();
      if (currentSlide?.url) {
        document.documentElement.style.setProperty(
          '--bg-image',
          `url(${JSON.stringify(currentSlide.url)})`,
        );
        document.documentElement.dataset.hasBgPhoto = 'true';
      }
    } else if (settings.backgroundImage) {
      document.documentElement.style.setProperty(
        '--bg-image',
        `url(${JSON.stringify(settings.backgroundImage)})`,
      );
      document.documentElement.dataset.hasBgPhoto = 'true';
    } else {
      document.documentElement.style.removeProperty('--bg-image');
      delete document.documentElement.dataset.hasBgPhoto;
    }
    els.app.dataset.tileSize = settings.tileSize || 'medium';
    els.app.dataset.showLabels = String(settings.showLabels !== false);
    els.app.dataset.groupDisplay = settings.groupDisplay || 'flat';
    const showPanel =
      Boolean(settings.showBookmarks) ||
      Boolean(settings.showNotes) ||
      settings.showRecent !== false;
    els.app.dataset.showBookmarks = String(showPanel);

    const columns = Number(settings.columns) || 0;
    els.grid.dataset.columns = String(columns);
    if (columns > 0) els.grid.style.setProperty('--columns', String(columns));
    else els.grid.style.removeProperty('--columns');
  }

  function applyPanelVisibility() {
    const settings = state.getSettings();
    const showBookmarks = Boolean(settings.showBookmarks);
    const showNotes = Boolean(settings.showNotes);
    const showRecent = settings.showRecent !== false;
    const showPanel = showBookmarks || showNotes || showRecent;
    els.rightPanel.hidden = !showPanel;
    els.app.dataset.showBookmarks = String(showPanel);
    els.recentBar.hidden = !showRecent;
    els.notesWidget.hidden = !showNotes;
    els.bookmarksWidget.hidden = !showBookmarks;
    const divRN = document.getElementById('panel-divider-rn');
    const divNB = document.getElementById('panel-divider');
    if (divRN) divRN.hidden = !(showRecent && showNotes);
    if (divNB) divNB.hidden = !(showNotes && showBookmarks) && !(showRecent && !showNotes && showBookmarks);
  }

  function syncHostedControls() {
    if (!els.bgHostedIntervalRow) return;
    const playback = els.settingsForm.querySelector('input[name="bg-hosted-playback"]:checked')?.value || 'slideshow';
    els.bgHostedIntervalRow.hidden = playback === 'fixed';
  }

  function renderHostedCategoryOptions(categories = [], selectedValue = 'all') {
    if (!els.settingBgHostedCategory) return;
    const rawList = Array.isArray(categories) ? categories : [];
    const items = rawList
      .map((entry) => (
        typeof entry === 'string'
          ? { value: entry, displayLabel: entry }
          : { value: entry?.value, displayLabel: entry?.displayLabel || entry?.value }
      ))
      .filter((entry) => entry.value);
    els.settingBgHostedCategory.innerHTML = '';

    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All anime';
    els.settingBgHostedCategory.appendChild(allOpt);

    const validValues = new Set();
    for (const item of items) {
      validValues.add(item.value);
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.displayLabel;
      els.settingBgHostedCategory.appendChild(opt);
    }

    const clean = String(selectedValue || 'all').trim() || 'all';
    els.settingBgHostedCategory.value = clean === 'all' || validValues.has(clean) ? clean : 'all';
  }

  function setBgMode(mode, { fromUser = false } = {}) {
    bgMode = BG_MODES.has(mode) ? mode : 'none';
    setActiveTab('[data-bg-mode]', '.bg-picker [data-bg-panel]', 'bgPanel', bgMode, 'bgMode');
    if (bgMode === 'none') {
      els.settingBgImage.value = '';
      els.settingBgImageUrl.value = '';
      els.settingBgFile.value = '';
      els.bgUploadStatus.hidden = true;
      els.btnClearBg.hidden = true;
    } else if (bgMode === 'url') {
      els.settingBgImage.value = els.settingBgImageUrl.value.trim();
    } else if (bgMode === 'anime' && fromUser) {
      if (!ctx.slideshow?.getSlideCount?.('all')) {
        loadHostedWallpapers({ force: false });
      }
    }
    updateBgPreview();
  }

  async function loadHostedWallpapers({ force = false } = {}) {
    if (!ctx.slideshow) return;
    const category = els.settingBgHostedCategory?.value || 'all';
    if (els.bgHostedStatus) {
      els.bgHostedStatus.textContent = `Syncing wallpapers from ${DEFAULT_HOSTED_REPO}…`;
    }
    try {
      const { slides, categories } = await ctx.slideshow.loadHostedSlides({ force, category });
      renderHostedCategoryOptions(categories, category);
      if (!slides.length) {
        if (els.bgHostedStatus) {
          els.bgHostedStatus.textContent = 'No images found in wallpapers/. Add images and push to GitHub.';
        }
        updateBgPreview();
        return;
      }
      if (els.bgHostedStatus) {
        els.bgHostedStatus.textContent = `Synced ${slides.length} anime wallpaper${slides.length === 1 ? '' : 's'} from ${DEFAULT_HOSTED_REPO}.`;
      }
      updateBgPreview();
    } catch (err) {
      if (els.bgHostedStatus) {
        els.bgHostedStatus.textContent = err?.message || 'Could not sync wallpapers from GitHub.';
      }
    }
  }

  async function applyBackgroundFile(file) {
    try {
      const dataUrl = await fileToBackgroundDataUrl(file);
      els.settingBgImage.value = dataUrl;
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = `Ready: ${file.name}`;
      els.btnClearBg.hidden = false;
      if (bgMode !== 'upload') setBgMode('upload');
      updateBgPreview();
      toast.show('Photo ready');
    } catch (error) {
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = error.message || 'Upload failed';
      toast.show(error.message || 'Upload failed');
    }
  }

  function clearBackgroundPhoto() {
    els.settingBgImage.value = '';
    els.settingBgImageUrl.value = '';
    els.settingBgFile.value = '';
    els.bgUploadStatus.hidden = true;
    els.btnClearBg.hidden = true;
    setBgMode('none');
    updateBgPreview();
  }

  function updateBgPreview() {
    const image = els.settingBgImage.value.trim();
    const color = normalizeHex(els.settingBgColor.value) || BG_DARK;
    els.bgPreview.style.backgroundColor = color;
    if (bgMode === 'anime') {
      const category = els.settingBgHostedCategory?.value || 'all';
      const slide = ctx.slideshow?.getCurrentSlide?.(category);
      els.bgPreviewWrap.hidden = false;
      if (slide?.url) {
        const safe = slide.url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        els.bgPreview.style.backgroundImage = `url("${safe}")`;
      } else {
        els.bgPreview.style.backgroundImage = resolveBackgroundGradient(color, selectedBgGradient);
      }
    } else if (image) {
      els.bgPreviewWrap.hidden = false;
      const safe = image.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      els.bgPreview.style.backgroundImage = `url("${safe}")`;
    } else {
      els.bgPreview.style.backgroundImage = resolveBackgroundGradient(color, selectedBgGradient);
      els.bgPreviewWrap.hidden = bgMode === 'none';
    }
    syncBgPresetSelection(color);
    syncBgGradientSelection(selectedBgGradient);
  }

  function syncBgPresetSelection(color) {
    if (!els.bgPresets) return;
    const selected = (normalizeHex(color) || BG_DARK).toLowerCase();
    for (const btn of els.bgPresets.querySelectorAll('[data-bg-preset]')) {
      const active = (btn.dataset.bgPreset || '').toLowerCase() === selected;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    }
  }

  function syncBgGradientSelection(gradientId) {
    if (!els.bgGradientPresets) return;
    const activeId = gradientId || 'auto';
    for (const btn of els.bgGradientPresets.querySelectorAll('[data-bg-gradient]')) {
      const active = btn.dataset.bgGradient === activeId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    }
  }

  function setBackgroundColor(color, { live = false, gradientMode = selectedBgGradient } = {}) {
    const next = normalizeHex(color) || BG_DARK;
    selectedBgGradient = gradientMode;
    els.settingBgColor.value = toColorInput(next, BG_DARK);
    updateBgPreview();
    if (live) {
      // Live-preview background + opposite font color so contrast is obvious.
      applyContrastFromBackground(next, selectedBgGradient);
    }
  }

  function setBackgroundGradient(gradientId, { live = false } = {}) {
    const preset = findGradientPreset(gradientId);
    if (preset) {
      selectedBgGradient = preset.id;
      els.settingBgColor.value = toColorInput(preset.baseColor, BG_DARK);
    } else {
      selectedBgGradient = gradientId === 'none' ? 'none' : 'auto';
    }
    const color = normalizeHex(els.settingBgColor.value) || BG_DARK;
    updateBgPreview();
    if (live) {
      applyContrastFromBackground(color, selectedBgGradient);
    }
  }

  function renderBgGradients() {
    if (!els.bgGradientPresets) return;
    const light = BG_GRADIENTS.filter((g) => g.group === 'light');
    const dark = BG_GRADIENTS.filter((g) => g.group === 'dark');
    const swatch = (item) =>
      `<button type="button" class="bg-preset bg-gradient-swatch" role="radio" data-bg-gradient="${item.id}" ` +
      `style="background: ${item.gradient}" title="${item.label}" ` +
      `aria-label="${item.label}" aria-checked="false"></button>`;

    els.bgGradientPresets.innerHTML =
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Light gradients</span>` +
      `<div class="bg-preset-swatches" role="presentation">${light.map(swatch).join('')}</div>` +
      `</div>` +
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Dark gradients</span>` +
      `<div class="bg-preset-swatches" role="presentation">${dark.map(swatch).join('')}` +
      `<button type="button" class="chip bg-gradient-mode-chip" role="radio" data-bg-gradient="auto" aria-checked="false" title="Match gradient to selected color">Auto</button>` +
      `<button type="button" class="chip bg-gradient-mode-chip" role="radio" data-bg-gradient="none" aria-checked="false" title="Use flat solid background color">Solid only</button>` +
      `</div>` +
      `</div>`;
  }

  function renderBgPresets() {
    if (!els.bgPresets) return;
    const dark = BG_PRESETS.filter((p) => p.group === 'dark');
    const light = BG_PRESETS.filter((p) => p.group === 'light');
    const swatch = (preset) =>
      `<button type="button" class="bg-preset" role="radio" data-bg-preset="${preset.value}" ` +
      `style="background-color: ${preset.value}" title="${preset.label}" ` +
      `aria-label="${preset.label}" aria-checked="false"></button>`;

    els.bgPresets.innerHTML =
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Popular dark</span>` +
      `<div class="bg-preset-swatches" role="presentation">${dark.map(swatch).join('')}</div>` +
      `</div>` +
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Popular light</span>` +
      `<div class="bg-preset-swatches" role="presentation">${light.map(swatch).join('')}</div>` +
      `</div>`;
  }

  function syncColumnsLabel() {
    const value = Number(els.settingColumns.value);
    els.settingColumnsValue.textContent = value === 0 ? 'Auto' : String(value);
  }

  async function updateSyncStatus() {
    if (!els.settingsSyncStatus) return;
    const status = await syncClient.getStatus();
    if (!status.available) {
      els.settingsSyncStatus.textContent = 'Unavailable in local preview';
      if (els.btnSyncNow) els.btnSyncNow.disabled = true;
      return;
    }
    if (els.btnSyncNow) els.btnSyncNow.disabled = !els.settingSyncEnabled?.checked;
    if (!els.settingSyncEnabled?.checked) {
      els.settingsSyncStatus.textContent = 'Sync paused';
      return;
    }
    els.settingsSyncStatus.textContent = status.hasData
      ? `Synced · ${formatBytes(status.bytesInUse)} / ${formatBytes(status.maxBytes)}`
      : 'Ready to sync';
  }

  async function syncNow() {
    if (els.settingSyncEnabled && !els.settingSyncEnabled.checked) {
      toast.show('Enable Chrome Sync first');
      return;
    }
    state.patchSettings({ syncEnabled: true });
    await state.persist();
    await updateSyncStatus();
    toast.show('Synced to Chrome account');
  }

  function open() {
    const settings = state.getSettings();
    const bgImage = settings.backgroundImage || '';
    selectedBgGradient = settings.backgroundGradient || 'auto';
    els.settingBgColor.value = toColorInput(settings.backgroundColor || BG_DARK, BG_DARK);
    els.settingBgImage.value = bgImage;
    els.settingBgImageUrl.value = bgImage.startsWith('http') ? bgImage : '';
    els.settingBgFile.value = '';
    els.bgUploadStatus.hidden = true;
    els.btnClearBg.hidden = !bgImage;
    els.settingColumns.value = String(settings.columns || 0);
    els.settingShowLabels.checked = settings.showLabels !== false;
    els.settingShowDescription.checked = settings.showDescription !== false;
    els.settingShowBookmarks.checked = Boolean(settings.showBookmarks);
    els.settingShowNotes.checked = Boolean(settings.showNotes);
    els.settingShowRecent.checked = settings.showRecent !== false;
    els.settingRecentCount.value = String(settings.recentCount || 5);
    els.settingShowFavorites.checked = settings.showFavorites !== false;
    if (els.settingSyncEnabled) {
      els.settingSyncEnabled.checked = settings.syncEnabled !== false;
    }
    const hostedCategories = ctx.slideshow?.getHostedCategories?.() || [];
    const selectedCategory = settings.backgroundHostedCategory || 'all';
    renderHostedCategoryOptions(hostedCategories, selectedCategory);
    const playback = (settings.backgroundHostedPlayback || settings.backgroundAnimePlayback) === 'fixed'
      ? 'fixed'
      : 'slideshow';
    for (const input of els.settingsForm.querySelectorAll('input[name="bg-hosted-playback"]')) {
      input.checked = input.value === playback;
    }
    if (els.settingBgHostedInterval) {
      els.settingBgHostedInterval.value = String(
        normalizeSlideshowSeconds(settings.backgroundHostedIntervalSec ?? settings.backgroundAnimeIntervalSec),
      );
    }
    syncHostedControls();
    if (els.bgHostedStatus) {
      const hostedCount = ctx.slideshow?.getSlideCount?.(selectedCategory) || 0;
      els.bgHostedStatus.textContent = hostedCount
        ? `Ready: ${hostedCount} anime wallpaper${hostedCount === 1 ? '' : 's'} synced.`
        : 'Click Sync from GitHub to load your anime wallpapers.';
    }

    syncColumnsLabel();
    for (const input of els.settingsForm.querySelectorAll('input[name="tile-size"]')) {
      input.checked = input.value === (settings.tileSize || 'medium');
    }
    const mode = resolveBackgroundMode(settings);
    if (mode === 'anime') {
      setBgMode('anime');
      if (!hostedCategories.length) {
        loadHostedWallpapers({ force: false });
      }
    } else if (!bgImage) {
      setBgMode('none');
    } else if (bgImage.startsWith('data:')) {
      setBgMode('upload');
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = 'Using uploaded photo.';
      els.btnClearBg.hidden = false;
    } else {
      setBgMode('url');
    }
    updateBgPreview();
    ctx.imageCacheUi?.updateSettingsSummary();
    updateSyncStatus();
    els.settingsModal.showModal();
  }

  async function save(event) {
    event.preventDefault();
    const tileSize = els.settingsForm.querySelector('input[name="tile-size"]:checked')?.value || 'medium';
    let backgroundImage = '';
    if (bgMode === 'url') backgroundImage = els.settingBgImageUrl.value.trim();
    else if (bgMode === 'upload') backgroundImage = els.settingBgImage.value.trim();

    const backgroundHostedCategory = els.settingBgHostedCategory?.value || 'all';
    const backgroundHostedPlayback =
      els.settingsForm.querySelector('input[name="bg-hosted-playback"]:checked')?.value === 'fixed'
        ? 'fixed'
        : 'slideshow';
    const backgroundHostedIntervalSec = normalizeSlideshowSeconds(els.settingBgHostedInterval?.value);

    const backgroundColor = normalizeHex(els.settingBgColor.value) || BG_DARK;
    const palette = contrastPaletteForBackground(backgroundColor);

    state.patchSettings({
      backgroundColor,
      backgroundGradient: selectedBgGradient,
      // Keep theme toggle aligned with the contrast that the background requires.
      theme: palette.theme,
      backgroundMode: bgMode,
      backgroundImage,
      backgroundHostedCategory,
      backgroundHostedPlayback,
      backgroundHostedIntervalSec,
      tileSize,
      columns: Number(els.settingColumns.value) || 0,
      showLabels: els.settingShowLabels.checked,
      showDescription: els.settingShowDescription.checked,
      showBookmarks: els.settingShowBookmarks.checked,
      showNotes: els.settingShowNotes.checked,
      showRecent: els.settingShowRecent.checked,
      showFavorites: els.settingShowFavorites.checked,
      syncEnabled: els.settingSyncEnabled ? els.settingSyncEnabled.checked : true,
      recentCount: Math.max(1, Math.min(20, Number(els.settingRecentCount.value) || 5)),
    });

    if (bgMode === 'anime') {
      await ctx.slideshow?.loadHostedSlides({ category: backgroundHostedCategory });
    }

    apply(state.getSettings());
    applyPanelVisibility();
    if (bgMode === 'anime') {
      await ctx.slideshow?.start(state.getSettings());
    } else {
      ctx.slideshow?.stop();
    }
    if (els.settingShowBookmarks.checked) bookmarks.load();
    ctx.recent?.render();
    await state.persist();
    els.settingsModal.close();
    toast.show('Dashboard updated');
  }

  async function reset() {
    const ok = window.confirm(
      'Reset shortcuts and settings to defaults?\n\n' +
      'A backup of your current data will be created automatically so you can restore it later.',
    );
    if (!ok) return;
    try {
      await createBackup('auto-reset');
    } catch (err) {
      console.warn('Failed to create backup before reset:', err);
    }
    await state.reset();
    apply(state.getSettings());
    grid.render();
    els.settingsModal.close();
    toast.show('Defaults restored (backup created)');
  }

  function resetTheme() {
    state.patchSettings({ backgroundGradient: 'auto', backgroundColor: BG_DARK });
    const { resolved } = ctx.theme.applyWithBackground('auto');
    applyPanelVisibility();
    state.persist();
    toast.show(`Theme reset to system (${resolved} mode)`);
  }

  function init() {
    renderBgGradients();
    renderBgPresets();
    els.btnSettings.addEventListener('click', () => open());
    els.settingsModalClose.addEventListener('click', () => els.settingsModal.close());
    els.btnSettingsCancel.addEventListener('click', () => els.settingsModal.close());
    // Restore committed background if the user only live-previewed (Esc / cancel / X).
    els.settingsModal.addEventListener('close', () => {
      apply(state.getSettings());
      ctx.slideshow?.start(state.getSettings());
    });
    els.settingsForm.addEventListener('submit', save);
    els.btnReset.addEventListener('click', reset);
    els.btnResetTheme.addEventListener('click', resetTheme);
    els.settingColumns.addEventListener('input', syncColumnsLabel);
    els.settingSyncEnabled?.addEventListener('change', updateSyncStatus);
    els.btnSyncNow?.addEventListener('click', syncNow);

    for (const tab of document.querySelectorAll('[data-bg-mode]')) {
      tab.addEventListener('click', () => setBgMode(tab.dataset.bgMode, { fromUser: true }));
    }
    for (const input of els.settingsForm.querySelectorAll('input[name="bg-hosted-playback"]')) {
      input.addEventListener('change', syncHostedControls);
    }
    els.bgHostedIntervalChips?.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-hosted-sec]');
      if (!chip || !els.settingBgHostedInterval) return;
      els.settingBgHostedInterval.value = chip.dataset.hostedSec;
    });
    els.settingBgHostedCategory?.addEventListener('change', async () => {
      const category = els.settingBgHostedCategory.value || 'all';
      await ctx.slideshow?.setHostedCategory?.(category);
      updateBgPreview();
    });
    els.btnRefreshHostedSlides?.addEventListener('click', () => {
      loadHostedWallpapers({ force: true });
    });
    els.btnNextHostedSlide?.addEventListener('click', async () => {
      const category = els.settingBgHostedCategory?.value || 'all';
      if (!ctx.slideshow?.getSlideCount(category)) {
        await loadHostedWallpapers({ force: true });
      } else {
        await ctx.slideshow?.advanceSlide?.(category);
        updateBgPreview();
      }
    });
    els.settingBgImageUrl.addEventListener('input', () => {
      if (bgMode !== 'url') return;
      els.settingBgImage.value = els.settingBgImageUrl.value.trim();
      updateBgPreview();
    });
    els.settingBgColor.addEventListener('input', () => {
      setBackgroundColor(els.settingBgColor.value, { live: true, gradientMode: 'auto' });
    });
    if (els.bgGradientPresets) {
      els.bgGradientPresets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bg-gradient]');
        if (!btn) return;
        setBackgroundGradient(btn.dataset.bgGradient, { live: true });
      });
    }
    if (els.bgPresets) {
      els.bgPresets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bg-preset]');
        if (!btn) return;
        setBackgroundColor(btn.dataset.bgPreset, { live: true, gradientMode: 'auto' });
      });
    }
    els.settingBgFile.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (file) await applyBackgroundFile(file);
    });
    els.btnClearBg.addEventListener('click', clearBackgroundPhoto);
    els.bgUploadDrop.addEventListener('dragover', (event) => {
      event.preventDefault();
      els.bgUploadDrop.classList.add('is-dragover');
    });
    els.bgUploadDrop.addEventListener('dragleave', () => els.bgUploadDrop.classList.remove('is-dragover'));
    els.bgUploadDrop.addEventListener('drop', async (event) => {
      event.preventDefault();
      els.bgUploadDrop.classList.remove('is-dragover');
      const file = event.dataTransfer?.files?.[0];
      if (file) await applyBackgroundFile(file);
    });
  }

  return { init, open, apply, applyPanelVisibility };
}