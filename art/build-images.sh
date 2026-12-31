#!/usr/bin/env bash
# Rebuilds the web images in public/gear from the original artwork in art/gear (needs cwebp).
#   <name>.webp        full resolution, used as 3D textures
#   <name>.thumb.webp  640px, used by the shop cards
set -euo pipefail
cd "$(dirname "$0")/.."
find art/gear -name '*.png' -print0 | xargs -0 -P 8 -I{} bash -c '
  src="$1"; out="public/${src#art/}"; out="${out%.png}"
  mkdir -p "$(dirname "$out")"
  cwebp -quiet -q 86 -alpha_q 95 -m 6 -sharp_yuv "$src" -o "$out.webp"
  cwebp -quiet -q 82 -alpha_q 90 -m 6 -sharp_yuv -resize 640 0 "$src" -o "$out.thumb.webp"
' _ {}

# Lobby icons and small pictures: same name, WebP, next to the other public files.
for src in art/ui/*.png; do
  cwebp -quiet -q 88 -alpha_q 95 -m 6 -sharp_yuv "$src" -o "public/$(basename "${src%.png}").webp"
done
