#!/usr/bin/env bash
# Build a separate ad-hoc signed Mac beta. Never edit the installed SPIN bundle.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin ]] || { echo 'macOS 14 or newer required' >&2; exit 1; }
if [[ -z "${DEVELOPER_DIR:-}" && -x /Library/Developer/CommandLineTools/usr/bin/swiftc ]]; then
  export DEVELOPER_DIR=/Library/Developer/CommandLineTools
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
app="$tmp/SPIN Daily.app"
contents="$app/Contents"
res="$contents/Resources"
mkdir -p "$contents/MacOS" "$res/ui" "$res/scripts/lib" dist
cp app/daily/{index.html,daily.js} assets/branding/spin-icon.svg "$res/ui/"
cp assets/branding/SPIN.icns "$res/"
cp scripts/org "$res/scripts/"
cp scripts/lib/{daily,daily-workers,brief,job-attention,mission,spin-runtime}.js "$res/scripts/lib/"
cp LICENSE "$res/"
cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>SPIN Daily</string>
<key>CFBundleIdentifier</key><string>dev.spin.daily</string>
<key>CFBundleExecutable</key><string>Daily</string>
<key>CFBundleShortVersionString</key><string>5.0.0</string>
<key>CFBundleVersion</key><string>50001</string>
<key>CFBundleIconFile</key><string>SPIN</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
PLIST
arch="$(uname -m)"
swift="$(xcrun --find swiftc)"
"$swift" -sdk "$(xcrun --sdk macosx --show-sdk-path)" -module-cache-path "${SPIN_MODULE_CACHE:-$tmp/modules}" \
  -target "$arch-apple-macos14.0" -O app/daily/main.swift -o "$contents/MacOS/Daily"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
if [[ "${1:-}" == --test ]]; then
  SPIN_DAILY_HOME="$tmp/profile" "$contents/MacOS/Daily" --smoke
fi
zip="SPIN-Daily-macOS-$arch.zip"
ditto -c -k --keepParent "$app" "$tmp/$zip"
if [[ -e 'dist/SPIN Daily.app' ]]; then
  [[ "$(plutil -extract CFBundleIdentifier raw -o - 'dist/SPIN Daily.app/Contents/Info.plist')" == dev.spin.daily ]]
  mv 'dist/SPIN Daily.app' "$tmp/previous.app"
fi
mv "$app" dist/
mv "$tmp/$zip" dist/
(cd dist && shasum -a 256 "$zip" | tee "$zip.sha256")
