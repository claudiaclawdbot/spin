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
name="SPIN Daily"
identifier=dev.spin.daily
binary=Daily
version=5.0.0
build=50029
preview=0
if [[ "${1:-}" == --whirlhouse ]]; then
  shift
  name=Whirlhouse
  identifier=app.whirlhouse.mac
  binary=Whirlhouse
  version=6.3.0
  build=60300
  preview=1
fi
app="$tmp/$name.app"
contents="$app/Contents"
res="$contents/Resources"
mkdir -p "$contents/MacOS" "$res/ui" "$res/scripts/lib" dist
if (( preview )); then
  scripts/whirlhouse-runtime.sh "$contents"
fi
cp app/daily/{index.html,daily.js} docs/assets/spin-cap.svg "$res/ui/"
cp scripts/org "$res/scripts/"
cp scripts/lib/{daily,daily-outcome,daily-discovery,daily-portfolio,daily-changes,daily-context,daily-grok,daily-routing,daily-navigator,daily-workers,brief,job-attention,mission,spin-runtime}.js "$res/scripts/lib/"
if (( preview )); then
  cp scripts/lib/whirlhouse.js scripts/lib/{preview,daily,whirlhouse}-*.js "$res/scripts/lib/"
  cp scripts/{codex-computer-use.sh,omp-mcp-bootstrap.js} "$res/scripts/"
  cp app/daily/whirlhouse.js "$res/ui/"
  sed -i '' 's@<script src="daily.js">@<script src="whirlhouse.js"></script><script src="daily.js">@;s@<title>SPIN Daily</title>@<title>Whirlhouse</title>@;s@<strong>SPIN <span>Daily</span></strong><b class="beta">BETA</b>@<strong>Whirlhouse</strong>@;s/How Daily works/How it works/g' "$res/ui/index.html"
  # The data directory and wire protocol remain compatible with Daily.
  sed -i '' -E 's/SPIN Daily/Whirlhouse/g;s/How Daily works/How it works/g;s/Daily (limit|start|queue)/Background \1/g;s/Daily/Whirlhouse/g' "$res/ui/daily.js"
fi
cp LICENSE "$res/"
# Fixed Terminal launchers share the same executable resolution as the worker.
mkdir "$res/connect"
for provider in omp codex claude grok; do
  launcher="$res/connect/$provider.command"
  cat > "$launcher" <<'LAUNCHER'
#!/bin/bash -p
set -eu
cd -P -- "${0%/*}/.."
provider="${0##*/}"
for node in "$PWD/bin/node" /usr/local/bin/node /opt/homebrew/bin/node; do
  if [[ -x "$node" ]]; then
    exec /usr/bin/env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin LANG="${LANG:-en_US.UTF-8}" \
      TERM="${TERM:-xterm-256color}" TMPDIR="${TMPDIR:-/tmp}" "$node" "$PWD/scripts/lib/daily-workers.js" "${provider%.command}"
  fi
done
echo 'Install Node.js 22 or newer, then reopen SPIN Daily.' >&2
exit 1
LAUNCHER
  if (( preview )); then
    sed -i '' 's@/usr/bin/env -i @/usr/bin/env -i SPIN_PREVIEW=1 @;s/SPIN Daily/Whirlhouse/g' "$launcher"
  fi
  chmod 755 "$launcher"
  bash -n "$launcher"
done
cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>$name</string>
<key>CFBundleIdentifier</key><string>$identifier</string>
<key>CFBundleExecutable</key><string>$binary</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$build</string>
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
  -target "$arch-apple-macos14.0" -O app/daily/main.swift -o "$contents/MacOS/$binary"
if (( preview )); then
  "$swift" -sdk "$(xcrun --sdk macosx --show-sdk-path)" -module-cache-path "${SPIN_MODULE_CACHE:-$tmp/modules}" \
    -target "$arch-apple-macos14.0" -O scripts/whirlhouse-browser.swift -o "$res/bin/whirlhouse-browser"
  codesign --force --sign - "$res/bin/whirlhouse-browser"
fi
# Render the same vector as the site and sidebar without touching the 4.1 icon.
cat > "$tmp/icon.swift" <<'SWIFT'
import AppKit
let args = CommandLine.arguments
guard let cap = NSImage(contentsOfFile:args[1]) else { fatalError("Cannot load cap") }
func chunk(_ type:String, _ bytes:Data) -> Data {
    var data = Data(type.utf8)
    withUnsafeBytes(of: UInt32(bytes.count + 8).bigEndian) { data.append(contentsOf:$0) }
    data.append(bytes)
    return data
}
// macOS decodes the small 1x slots as planar ARGB. Use literal runs of 128
// bytes per channel. Larger and Retina slots accept PNG directly.
func smallIcon(_ rep: NSBitmapImageRep) -> Data {
    var result = Data("ARGB".utf8)
    let pixels = rep.bitmapData!
    for channel in [3, 0, 1, 2] {
        for i in 0..<(rep.pixelsWide * rep.pixelsHigh) {
            if i % 128 == 0 { result.append(127) }
            let offset = i / rep.pixelsWide * rep.bytesPerRow + i % rep.pixelsWide * 4
            result.append(pixels[offset + channel])
        }
    }
    return result
}
var icons = Data()
for (type, size) in [("ic04",16),("ic05",32),("ic07",128),("ic08",256),
                     ("ic09",512),("ic10",1024),("ic11",32),("ic12",64),("ic13",256),("ic14",512)] {
    let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,
        samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    let n = CGFloat(size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rep)!
    NSColor(calibratedWhite:0.98,alpha:1).setFill()
    NSBezierPath(roundedRect:NSRect(x:n*0.085,y:n*0.085,width:n*0.83,height:n*0.83),
                 xRadius:n*0.192,yRadius:n*0.192).fill()
    cap.draw(in:NSRect(x:n*0.132,y:n*0.125,width:n*0.736,height:n*0.736))
    NSGraphicsContext.restoreGraphicsState()
    let data = type == "ic04" || type == "ic05" ? smallIcon(rep) : rep.representation(using:.png,properties:[:])!
    icons.append(chunk(type, data))
}
let destination = URL(fileURLWithPath:args[2])
try chunk("icns",icons).write(to:destination)
guard NSImage(contentsOf:destination)?.isValid == true else { fatalError("Invalid icon") }
SWIFT
"$swift" -sdk "$(xcrun --sdk macosx --show-sdk-path)" -module-cache-path "${SPIN_MODULE_CACHE:-$tmp/modules}" \
  "$tmp/icon.swift" -o "$tmp/render-cap"
"$tmp/render-cap" "$res/ui/spin-cap.svg" "$res/SPIN.icns"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
if [[ "${1:-}" == --test ]]; then
  if (( preview )); then
    mkdir -p "$tmp/empty"
    (cd "$tmp/empty" && env -i HOME="$tmp/empty" SPIN_PREVIEW=1 PATH=/usr/bin:/bin \
      "$res/bin/node" - "$res" <<'NODE'
const assert = require('node:assert/strict');
const root = require('node:fs').realpathSync(process.argv[2]);
const lib = root+'/scripts/lib/';
const floors = require(lib+'preview-floors').status();
assert.equal(process.execPath,require('node:fs').realpathSync(root+'/bin/node'));
assert.equal(require(lib+'preview-omp').binary(),root+'/bin/omp');
assert.ok(floors.installed && floors.engines.includes('omp') && floors.engines.includes('terminal'));
require(lib+'whirlhouse');
assert.equal(require(root+'/typescript').version,require(root+'/whirlhouse-runtime.json').typescript.version);
console.log('Whirlhouse coordinator, OMP and split terminal resolved in a fresh profile.');
NODE
    )
  fi
  SPIN_DAILY_HOME="$tmp/profile" "$contents/MacOS/$binary" --smoke
fi
zip="${name// /-}-macOS-$arch.zip"
ditto -c -k --keepParent "$app" "$tmp/$zip"
if [[ -e "dist/$name.app" ]]; then
  [[ "$(plutil -extract CFBundleIdentifier raw -o - "dist/$name.app/Contents/Info.plist")" == "$identifier" ]]
  mv "dist/$name.app" "$tmp/previous.app"
fi
mv "$app" dist/
mv "$tmp/$zip" dist/
(cd dist && shasum -a 256 "$zip" | tee "$zip.sha256")
