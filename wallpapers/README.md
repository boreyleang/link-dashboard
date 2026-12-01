# Hosted Wallpapers

Drop `.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, or `.gif` background images into this directory (or organize them into category subfolders like `wallpapers/anime/`, `wallpapers/nature/`, `wallpapers/minimal/`) and push to GitHub.

- In the extension, open **Customize → Background photo → My GitHub** to use images from `wallpapers/` automatically.
- `wallpapers/` is **not** included inside the Chrome extension `.zip` (`scripts/package.mjs`), so your extension stays lightweight while your GitHub repository hosts your wallpaper collection.
- Pushing changes to `wallpapers/` triggers `.github/workflows/wallpapers-index.yml` to update `wallpapers/index.json` (or you can run `node scripts/generate-wallpapers-index.mjs` locally).
