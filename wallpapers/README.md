# Hosted Wallpapers

Drop `.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, or `.gif` background images directly into category folders (no deep subdirectories needed) and name anime files as `[anime_name]__[image_name].jpg`:

```text
wallpapers/
├── anime/
│   ├── one_piece__luffy_thousand_sunny.jpg
│   ├── one_piece__zoro_wano_sakura.jpg
│   ├── naruto__hokage_rock_sunset.jpg
│   ├── naruto__ichiraku_ramen_night.jpg
│   └── solo_leveling__jinwoo_cartenon_temple.jpg
├── nature/
│   └── mount_fuji_twilight.jpg
└── minimal/
    └── dark_obsidian_waves.jpg
```

How double-underscore (`__`) splitting works:

- **`one_piece__luffy_thousand_sunny.jpg`** inside `wallpapers/anime/` splits automatically into:
  - Series category: **`anime/one_piece`** (shown in Settings under `Anime (all)` as **`One Piece`**, and on the dashboard pill as **`🖼️ One Piece`**)
  - Wallpaper title: **`Luffy Thousand Sunny`**
- You can pick **`Anime (all)`** to rotate across every anime photo inside `wallpapers/anime/`, or pick a specific series like **`One Piece`** or **`Naruto`**.
- `wallpapers/` is **not** included inside the Chrome extension `.zip` (`scripts/package.mjs`), so your extension stays lightweight while GitHub hosts your images.
- Pushing to `wallpapers/` triggers `.github/workflows/wallpapers-index.yml` to update `wallpapers/index.json` (or run `node scripts/generate-wallpapers-index.mjs` locally).
