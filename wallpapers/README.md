# Hosted Wallpapers

Drop `.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, or `.gif` background images into this directory and organize them into nested category/series subfolders (any depth), for example:

```text
wallpapers/
├── anime/
│   ├── one_piece/
│   │   ├── luffy-gear5.jpg
│   │   └── sunny-4k.webp
│   ├── naruto/
│   │   └── konoha-night.jpg
│   └── solo_leveling/
│       └── arise.png
├── nature/
│   └── fuji-sunset.jpg
└── minimal/
    └── dark-grid.png
```

How it works:

- Open **Customize → Background photo → My GitHub** and click **Sync from GitHub**.
- Choosing **`anime (all)`** rotates through every subfolder under `wallpapers/anime/`, while choosing **`One Piece`** or **`Naruto`** loads only images inside that series directory.
- `wallpapers/` is **not** included inside the Chrome extension `.zip` (`scripts/package.mjs`), so your extension stays lightweight while your GitHub repository hosts your wallpaper collection.
- Pushing changes to `wallpapers/` triggers `.github/workflows/wallpapers-index.yml` to update `wallpapers/index.json` (or run `node scripts/generate-wallpapers-index.mjs` locally).
