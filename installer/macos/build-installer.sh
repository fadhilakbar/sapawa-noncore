#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
STAGE_DIR="$SCRIPT_DIR/stage"
DIST_DIR="$SCRIPT_DIR/dist"
APP_DIR="$STAGE_DIR/SapaWA.app"
RESOURCES_DIR="$APP_DIR/Contents/Resources/app"

rm -rf "$STAGE_DIR" "$DIST_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources" "$RESOURCES_DIR" "$DIST_DIR"

cd "$ROOT_DIR"
npm ci
npm run build

cp "$ROOT_DIR/package.json" "$RESOURCES_DIR/package.json"
cp "$ROOT_DIR/package-lock.json" "$RESOURCES_DIR/package-lock.json"
cp "$ROOT_DIR/.env.example" "$RESOURCES_DIR/.env.example"
cp -R "$ROOT_DIR/server" "$RESOURCES_DIR/server"
mkdir -p "$RESOURCES_DIR/web"
cp -R "$ROOT_DIR/web/dist" "$RESOURCES_DIR/web/dist"

cd "$RESOURCES_DIR"
npm ci --omit=dev

cp "$ROOT_DIR/installer/assets/sapawa.icns" "$APP_DIR/Contents/Resources/sapawa.icns"

NODE_BIN="$(command -v node)"
cp "$NODE_BIN" "$APP_DIR/Contents/MacOS/node-bin"
chmod +x "$APP_DIR/Contents/MacOS/node-bin"

cat > "$APP_DIR/Contents/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>SapaWA</string>
  <key>CFBundleDisplayName</key>
  <string>SapaWA</string>
  <key>CFBundleIdentifier</key>
  <string>id.sapawa.broadcast</string>
  <key>CFBundleVersion</key>
  <string>1.0.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleExecutable</key>
  <string>SapaWA</string>
  <key>CFBundleIconFile</key>
  <string>sapawa</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

cat > "$APP_DIR/Contents/MacOS/SapaWA" << 'EOF'
#!/usr/bin/env bash
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

BIN_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_SRC="$BIN_DIR/../Resources/app"
RUNTIME_DIR="$HOME/Library/Application Support/SapaWA"

mkdir -p "$RUNTIME_DIR/data" "$RUNTIME_DIR/auth_session" "$RUNTIME_DIR/logs"

if [ ! -f "$RUNTIME_DIR/.env" ]; then
  cp "$APP_SRC/.env.example" "$RUNTIME_DIR/.env"
fi

set -a
source "$RUNTIME_DIR/.env"
set +a
export SAPAWA_DATA_DIR="$RUNTIME_DIR"
PORT="${PORT:-8977}"

if ! /usr/bin/curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  cd "$APP_SRC"
  /usr/bin/nohup "$BIN_DIR/node-bin" "$APP_SRC/server/index.js" >> "$RUNTIME_DIR/logs/sapawa.log" 2>> "$RUNTIME_DIR/logs/sapawa-error.log" &
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
    if /usr/bin/curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
      break
    fi
    /bin/sleep 0.5
  done
fi

/usr/bin/open "http://localhost:$PORT"
EOF
chmod +x "$APP_DIR/Contents/MacOS/SapaWA"

codesign --force --deep --sign - "$APP_DIR"

ln -s /Applications "$STAGE_DIR/Applications"
hdiutil create -volname "SapaWA" -srcfolder "$STAGE_DIR" -ov -format UDZO "$DIST_DIR/SapaWA-macOS.dmg"
echo "Installer macOS siap di: $DIST_DIR/SapaWA-macOS.dmg"
