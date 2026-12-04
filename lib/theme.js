/**
 * Theme + background color helpers (pure).
 * Background picks drive text contrast so labels stay readable.
 */

/** Default backgrounds used by the theme system. */
export const BG_DARK = '#0f1221';
export const BG_LIGHT = '#eef2ff';

/**
 * Curated modern gradient backgrounds (paired light & dark).
 * Each gradient pairs with a matching base hex so contrast calculations
 * and text colors stay readable.
 */
export const BG_GRADIENTS = [
  // Modern dark gradients
  {
    id: 'dark-aurora',
    label: 'Midnight Aurora',
    group: 'dark',
    baseColor: '#0f1221',
    gradient: 'linear-gradient(135deg, #090d1f 0%, #131a38 48%, #21153b 100%)',
  },
  {
    id: 'dark-ocean',
    label: 'Deep Ocean',
    group: 'dark',
    baseColor: '#09192f',
    gradient: 'linear-gradient(135deg, #061224 0%, #0d2542 50%, #0e2e3f 100%)',
  },
  {
    id: 'dark-emerald',
    label: 'Emerald Night',
    group: 'dark',
    baseColor: '#0a1f1a',
    gradient: 'linear-gradient(135deg, #061512 0%, #0d2b24 52%, #102436 100%)',
  },
  {
    id: 'dark-plum',
    label: 'Velvet Plum',
    group: 'dark',
    baseColor: '#171026',
    gradient: 'linear-gradient(135deg, #120b20 0%, #26143e 50%, #171b3a 100%)',
  },
  {
    id: 'dark-slate',
    label: 'Carbon Slate',
    group: 'dark',
    baseColor: '#111827',
    gradient: 'linear-gradient(135deg, #0b0f19 0%, #172033 50%, #1e293b 100%)',
  },
  {
    id: 'dark-dusk',
    label: 'Cosmic Dusk',
    group: 'dark',
    baseColor: '#181123',
    gradient: 'linear-gradient(135deg, #140f1f 0%, #2c183c 50%, #162238 100%)',
  },
  // Modern light gradients
  {
    id: 'light-aurora',
    label: 'Sky Aurora',
    group: 'light',
    baseColor: BG_LIGHT,
    gradient: 'linear-gradient(135deg, #dce6ff 0%, #f4f7ff 48%, #fae8ff 100%)',
  },
  {
    id: 'light-ocean',
    label: 'Ocean Mist',
    group: 'light',
    baseColor: '#e6f4fe',
    gradient: 'linear-gradient(135deg, #dbeafe 0%, #ecfeff 50%, #e0e7ff 100%)',
  },
  {
    id: 'light-mint',
    label: 'Morning Mint',
    group: 'light',
    baseColor: '#ecfdf5',
    gradient: 'linear-gradient(135deg, #d1fae5 0%, #eff6ff 55%, #f0fdfa 100%)',
  },
  {
    id: 'light-lavender',
    label: 'Soft Lavender',
    group: 'light',
    baseColor: '#f3f0ff',
    gradient: 'linear-gradient(135deg, #ede9fe 0%, #f8fafc 50%, #fce7f3 100%)',
  },
  {
    id: 'light-peach',
    label: 'Peach Sunrise',
    group: 'light',
    baseColor: '#fff5f0',
    gradient: 'linear-gradient(135deg, #ffedd5 0%, #fef2f2 50%, #fae8ff 100%)',
  },
  {
    id: 'light-pearl',
    label: 'Pearl Glass',
    group: 'light',
    baseColor: '#f4f6fb',
    gradient: 'linear-gradient(135deg, #ffffff 0%, #eef2ff 50%, #e2e8f0 100%)',
  },
];

/**
 * Popular recommended background colors (Customize swatches).
 * Grouped dark → light so users can pick a known-good palette quickly.
 */
export const BG_PRESETS = [
  // Popular dark
  { label: 'Dark navy', value: BG_DARK, group: 'dark' },
  { label: 'Black', value: '#000000', group: 'dark' },
  { label: 'Charcoal', value: '#1f2937', group: 'dark' },
  { label: 'Slate', value: '#1e293b', group: 'dark' },
  { label: 'Deep blue', value: '#0b1d36', group: 'dark' },
  { label: 'Forest', value: '#0f2419', group: 'dark' },
  { label: 'Plum', value: '#1a1228', group: 'dark' },
  { label: 'Espresso', value: '#1c1410', group: 'dark' },
  // Popular light
  { label: 'Soft light', value: BG_LIGHT, group: 'light' },
  { label: 'White', value: '#ffffff', group: 'light' },
  { label: 'Cloud gray', value: '#f3f4f6', group: 'light' },
  { label: 'Warm paper', value: '#faf7f2', group: 'light' },
  { label: 'Cool mist', value: '#e8eef8', group: 'light' },
  { label: 'Sky', value: '#e0f2fe', group: 'light' },
  { label: 'Mint', value: '#ecfdf5', group: 'light' },
  { label: 'Lavender', value: '#f5f3ff', group: 'light' },
];

/** Normalize a color string to lowercase #rrggbb, or null if invalid. */
export function normalizeHex(color) {
  if (typeof color !== 'string') return null;
  const value = color.trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : null;
}

/** Parse #rrggbb into 0–255 channels. */
export function parseHex(color) {
  const hex = normalizeHex(color);
  if (!hex) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

function srgbChannel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Relative luminance (WCAG), 0 = black, 1 = white.
 * Used to decide light vs dark text on a given background.
 */
export function relativeLuminance(color) {
  const rgb = parseHex(color);
  if (!rgb) return 0;
  return (
    0.2126 * srgbChannel(rgb.r) +
    0.7152 * srgbChannel(rgb.g) +
    0.0722 * srgbChannel(rgb.b)
  );
}

/** True when background is light enough that dark text is clearer. */
export function isLightBackground(color, threshold = 0.45) {
  return relativeLuminance(color) > threshold;
}

/**
 * Opposite-contrast UI palette for a background color.
 * Light backgrounds get dark text; dark backgrounds get light text.
 */
export function contrastPaletteForBackground(color) {
  const bg = normalizeHex(color) || BG_DARK;
  const light = isLightBackground(bg);

  if (light) {
    return {
      bg,
      isLight: true,
      theme: 'light',
      text: '#1a1d2e',
      textMuted: 'rgba(26, 29, 46, 0.68)',
      bgElevated: 'rgba(255, 255, 255, 0.62)',
      bgElevatedHover: 'rgba(255, 255, 255, 0.85)',
      border: 'rgba(26, 29, 46, 0.11)',
      shadow: '0 14px 36px rgba(26, 29, 46, 0.10), 0 2px 8px rgba(26, 29, 46, 0.05)',
      colorScheme: 'light',
    };
  }

  return {
    bg,
    isLight: false,
    theme: 'dark',
    text: '#f4f6ff',
    textMuted: 'rgba(244, 246, 255, 0.75)',
    bgElevated: 'rgba(255, 255, 255, 0.08)',
    bgElevatedHover: 'rgba(255, 255, 255, 0.14)',
    border: 'rgba(255, 255, 255, 0.16)',
    shadow: '0 18px 50px rgba(0, 0, 0, 0.35)',
    colorScheme: 'dark',
  };
}

/** Resolve stored theme preference to 'light' | 'dark'. */
export function resolveTheme(theme, prefersLight = false) {
  if (theme === 'light' || theme === 'dark') return theme;
  return prefersLight ? 'light' : 'dark';
}

/** Theme-matching default background. */
export function themeDefaultBackground(theme) {
  return theme === 'light' ? BG_LIGHT : BG_DARK;
}

/**
 * When the user is still on a stock theme background, swap it to match the
 * new theme so light text/dark text stay readable. Custom colors are kept.
 */
export function maybeSyncBackgroundForTheme(currentBg, theme) {
  const normalized = normalizeHex(currentBg);
  const nextDefault = themeDefaultBackground(theme);
  if (!normalized) return nextDefault;

  const stock = new Set(BG_PRESETS.map((p) => p.value.toLowerCase()));
  // Also treat the historical defaults and gradient base colors as stock.
  stock.add(BG_DARK.toLowerCase());
  stock.add(BG_LIGHT.toLowerCase());
  stock.add('#f3f5fb');
  for (const g of BG_GRADIENTS) {
    stock.add(g.baseColor.toLowerCase());
  }

  return stock.has(normalized) ? nextDefault : currentBg;
}

/** Find a gradient preset by id, or null when not found. */
export function findGradientPreset(id) {
  if (!id) return null;
  return BG_GRADIENTS.find((g) => g.id === id) || null;
}

/**
 * Resolve the CSS background gradient string for a background color + gradient setting.
 * Supports `'auto'` (modern gradient derived from theme/color), `'none'` (solid only),
 * or a preset id from BG_GRADIENTS.
 */
export function resolveBackgroundGradient(bgColor, gradientSetting = 'auto') {
  if (gradientSetting === 'none') return 'none';
  const preset = findGradientPreset(gradientSetting);
  if (preset) return preset.gradient;

  const bg = normalizeHex(bgColor) || BG_DARK;
  const light = isLightBackground(bg);
  if (light) {
    if (bg === BG_LIGHT || bg === '#f3f5fb') {
      return findGradientPreset('light-aurora').gradient;
    }
    return `linear-gradient(135deg, color-mix(in srgb, ${bg} 82%, #dbeafe) 0%, ${bg} 50%, color-mix(in srgb, ${bg} 84%, #ede9fe) 100%)`;
  }
  if (bg === BG_DARK) {
    return findGradientPreset('dark-aurora').gradient;
  }
  return `linear-gradient(135deg, color-mix(in srgb, ${bg} 86%, #020617) 0%, ${bg} 55%, color-mix(in srgb, ${bg} 82%, #312e81) 100%)`;
}

/**
 * Keep a stock gradient preset aligned when switching between light and dark themes.
 */
export function maybeSyncGradientForTheme(currentGradient, theme) {
  if (!currentGradient || currentGradient === 'auto' || currentGradient === 'none') {
    return currentGradient || 'auto';
  }
  const preset = findGradientPreset(currentGradient);
  if (!preset) return 'auto';
  if (preset.group === theme) return currentGradient;
  const suffix = preset.id.replace(/^(light|dark)-/, '');
  const counterpart = findGradientPreset(`${theme}-${suffix}`);
  return counterpart ? counterpart.id : `${theme}-aurora`;
}
