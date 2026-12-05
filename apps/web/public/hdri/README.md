# HDRI presets

These 1K equirectangular HDRIs back the whitelisted environment presets
(`studio` / `outdoor` / `neutral`) used by `@snap3d/shared` `HDRI_PRESETS`.

- License: CC0 (public domain), sourced from Poly Haven.
- Format: Radiance `.hdr`, 1024×512, RGBE.
- Files are renamed to stable keys; do not rename without updating
  `packages/shared/src/hdri.ts` and the admin whitelist.
- `*-preview.webp` are 256×128 equirectangular thumbnails generated from the
  same HDRIs (Reinhard tone map + gamma) for the admin environment selector.
- Total size stays under the 8 MB budget for the three files.
