#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
STAGE_DIR="$SCRIPT_DIR/stage"
DIST_DIR="$SCRIPT_DIR/dist"

rm -rf "$STAGE_DIR" "$DIST_DIR"
mkdir -p "$STAGE_DIR" "$DIST_DIR"

cd "$ROOT_DIR"
npm ci
npm run build

cd "$ROOT_DIR/desktop"
wails build -clean -platform darwin/arm64 -skipbindings

APP_DIR="$STAGE_DIR/SapaWA.app"
cp -R "$ROOT_DIR/desktop/build/bin/SapaWA.app" "$APP_DIR"

RESOURCES_DIR="$APP_DIR/Contents/Resources/app"
mkdir -p "$RESOURCES_DIR/web"

cp "$ROOT_DIR/package.json" "$RESOURCES_DIR/package.json"
cp "$ROOT_DIR/package-lock.json" "$RESOURCES_DIR/package-lock.json"
cp "$ROOT_DIR/.env.example" "$RESOURCES_DIR/.env.example"
cp -R "$ROOT_DIR/server" "$RESOURCES_DIR/server"
cp -R "$ROOT_DIR/web/dist" "$RESOURCES_DIR/web/dist"

cd "$RESOURCES_DIR"
npm ci --omit=dev

NODE_BIN="$(command -v node)"
cp "$NODE_BIN" "$RESOURCES_DIR/node-bin"
chmod +x "$RESOURCES_DIR/node-bin"

cp "$ROOT_DIR/installer/assets/sapawa.icns" "$APP_DIR/Contents/Resources/iconfile.icns"
cp "$ROOT_DIR/installer/assets/sapawa.icns" "$APP_DIR/Contents/Resources/sapawa.icns"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile iconfile" "$APP_DIR/Contents/Info.plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string iconfile" "$APP_DIR/Contents/Info.plist"

codesign --force --deep --sign - "$APP_DIR"

ln -s /Applications "$STAGE_DIR/Applications"
hdiutil create -volname "SapaWA" -srcfolder "$STAGE_DIR" -ov -format UDZO "$DIST_DIR/SapaWA-macOS.dmg"
echo "Installer macOS siap di: $DIST_DIR/SapaWA-macOS.dmg"
