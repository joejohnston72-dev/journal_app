#!/usr/bin/env bash
# UX-4: renders the Daybook Home Screen icons from design/icons/daybook.svg
# with the Chrome already installed on the machine. No package needed.
# Run once after changing the icon, then commit the PNGs in public/icons.
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || command -v chromium-browser)}"
SRC="$(pwd)/design/icons/daybook.svg"
OUT=public/icons
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

render() { # size file [rounded]
  local size=$1 file=$2 radius=${3:-0}
  cat > "$TMP/page.html" <<HTML
<!doctype html><html><body style="margin:0;background:transparent">
<img src="file://$SRC" width="$size" height="$size" style="display:block;border-radius:${radius}px">
</body></html>
HTML
  "$CHROME" --headless --disable-gpu --hide-scrollbars --default-background-color=00000000 \
    --window-size="$size,$size" --screenshot="$OUT/$file" "file://$TMP/page.html" >/dev/null 2>&1
  echo "$OUT/$file"
}

render 180 apple-touch-icon.png      # iOS rounds the corners itself
render 192 icon-192.png 40
render 512 icon-512.png 108
render 512 icon-512-maskable.png     # full bleed; the arc sits inside the safe zone
cp "$SRC" "$OUT/icon.svg"
