#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const WALLPAPERS_DIR = path.join(ROOT_DIR, 'wallpapers');
const INDEX_FILE = path.join(WALLPAPERS_DIR, 'index.json');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif']);

function isImageFile(filename) {
  return IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

async function walkWallpapers(dir, relDir = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const results = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;

    const absPath = path.join(dir, entry.name);
    const relPath = relDir ? path.join(relDir, entry.name) : entry.name;

    if (entry.isDirectory()) {
      const nested = await walkWallpapers(absPath, relPath);
      results.push(...nested);
      continue;
    }

    if (!entry.isFile() || !isImageFile(entry.name)) continue;

    const posixRel = toPosixPath(relPath);
    const parts = posixRel.split('/');
    const category = parts.length > 1 ? parts.slice(0, -1).join('/') : '';

    results.push({
      name: entry.name,
      path: posixRel,
      category,
    });
  }

  return results;
}

async function main() {
  try {
    await fs.access(WALLPAPERS_DIR);
  } catch {
    await fs.mkdir(WALLPAPERS_DIR, { recursive: true });
  }

  const images = await walkWallpapers(WALLPAPERS_DIR);
  images.sort((a, b) => a.path.localeCompare(b.path));

  let existingJson = '';
  try {
    existingJson = await fs.readFile(INDEX_FILE, 'utf8');
  } catch {
    existingJson = '';
  }

  // Keep existing updatedAt when image list did not change so git commits remain clean.
  let updatedAt = new Date().toISOString();
  if (existingJson) {
    try {
      const parsed = JSON.parse(existingJson);
      const prevImages = Array.isArray(parsed?.images) ? parsed.images : [];
      if (JSON.stringify(prevImages) === JSON.stringify(images) && typeof parsed?.updatedAt === 'string') {
        updatedAt = parsed.updatedAt;
      }
    } catch {
      // Ignore malformed existing JSON and regenerate cleanly.
    }
  }

  const payload = {
    updatedAt,
    images,
  };

  await fs.writeFile(INDEX_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`Generated wallpapers/index.json with ${images.length} image(s).`);
}

main().catch((err) => {
  console.error('Failed to generate wallpapers/index.json:', err);
  process.exitCode = 1;
});
