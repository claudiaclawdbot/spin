#!/bin/bash
# Stage verified, standalone runtimes into an empty Whirlhouse Contents directory.
# A release pin is changed by reviewing app/whirlhouse-runtime.json, never on launch.
set -euo pipefail
cd "$(dirname "$0")/.."
lock=app/whirlhouse-runtime.json
pin() { /usr/bin/plutil -extract "$1" raw -o - "$lock"; }
omp="$(pin omp.version)"
node="$(pin node.version)"
cmux="$(pin cmux.version)"
cache="$PWD/dist/whirlhouse-cache"
tmp="$(mktemp -d)"
mounted=0
cleanup(){
  if (( mounted )); then
    hdiutil detach -quiet "$tmp/dmg" || return 1
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
if [[ "${1:-}" == --check ]]; then
  curl --proto '=https' -fsSL --retry 2 https://api.github.com/repos/can1357/oh-my-pi/releases/latest > "$tmp/latest.json"
  latest="$(plutil -extract tag_name raw -o - "$tmp/latest.json")"
  printf 'Whirlhouse pins OMP v%s. Upstream stable is %s.\n' "$omp" "$latest"
  [[ "$latest" == "v$omp" ]] || { echo "Review https://github.com/can1357/oh-my-pi/releases/tag/$latest and refresh pins." >&2; exit 2; }
  exit 0
fi
case "$(uname -m)" in
  arm64) arch=arm64; cpu=arm64 ;;
  x86_64) arch=x64; cpu=x86_64 ;;
  *) echo 'Unsupported Mac architecture.' >&2; exit 1 ;;
esac
contents="${1:?Pass a new .app/Contents directory}"
res="$contents/Resources"
[[ "$contents" == /*.app/Contents && -d "$res" && ! -e "$res/bin" && ! -e "$contents/Helpers" ]] || {
  echo 'Expected a fresh app staging directory.' >&2; exit 1;
}
mkdir -p "$cache" "$res/bin" "$res/licenses" "$contents/Helpers" "$tmp/home"
verified() {
  [[ -f "$1" && ! -L "$1" && "$(shasum -a 256 "$1" | awk '{print $1}')" == "$2" ]]
}
fetch() {
  local file="$cache/$1" digest url="$3"
  digest="$(pin "$2")"
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]]
  if ! verified "$file" "$digest"; then
    echo "Fetching $1"
    curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 "$url" -o "$tmp/input"
    verified "$tmp/input" "$digest" || { echo "Digest mismatch for $1" >&2; exit 1; }
    mv -f "$tmp/input" "$file"
  fi
}
fetch "omp-$omp-darwin-$arch" "omp.$arch" "https://github.com/can1357/oh-my-pi/releases/download/v$omp/omp-darwin-$arch"
fetch "omp-$omp-LICENSE" omp.license "https://raw.githubusercontent.com/can1357/oh-my-pi/v$omp/LICENSE"
fetch "cmux-$cmux-$cpu.dmg" "cmux.$arch" "https://github.com/manaflow-ai/cmux/releases/download/v$cmux/cmux-macos-$cpu.dmg"
fetch "cmux-$cmux-LICENSE" cmux.license "https://raw.githubusercontent.com/manaflow-ai/cmux/v$cmux/LICENSE"
archive="node-v$node-darwin-$arch"
fetch "$archive.tar.gz" "node.$arch" "https://nodejs.org/dist/v$node/$archive.tar.gz"

ts="$(pin typescript.version)"
fetch "typescript-$ts.tgz" typescript.sha256 "https://registry.npmjs.org/typescript/-/typescript-$ts.tgz"
tar -xzf "$cache/typescript-$ts.tgz" -C "$tmp" package/lib/typescript.js package/LICENSE.txt package/ThirdPartyNoticeText.txt
cp "$tmp/package/lib/typescript.js" "$res/typescript.js"
cp "$tmp/package/LICENSE.txt" "$res/licenses/TypeScript.txt"
cp "$tmp/package/ThirdPartyNoticeText.txt" "$res/licenses/TypeScript-Notices.txt"
cp "$lock" "$res/"
cp licenses/THIRD_PARTY_NOTICES.md "$res/licenses/"
cp "$cache/omp-$omp-LICENSE" "$res/licenses/OMP.txt"
cp "$cache/cmux-$cmux-LICENSE" "$res/licenses/cmux.txt"
tar -xzf "$cache/$archive.tar.gz" -C "$tmp" "$archive/bin/node" "$archive/LICENSE"
cp "$tmp/$archive/LICENSE" "$res/licenses/Node.txt"
cp "$tmp/$archive/bin/node" "$res/bin/node"
cp "$cache/omp-$omp-darwin-$arch" "$res/bin/omp"
chmod 755 "$res/bin/"{omp,node}
for tool in node omp; do
  codesign --verify --strict "$res/bin/$tool"
done
isolated=(/usr/bin/env -i HOME="$tmp/home" PATH=/usr/bin:/bin)
[[ "$("${isolated[@]}" "$res/bin/node" --version)" == "v$node" ]]
[[ "$(cd "$tmp/home" && "${isolated[@]}" "$res/bin/omp" --version)" == "omp/$omp" ]]

terminal="$contents/Helpers/Whirlhouse Terminal.app"
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$tmp/dmg" "$cache/cmux-$cmux-$cpu.dmg"
mounted=1
codesign --verify --strict --deep "$tmp/dmg/cmux.app"
ditto --noextattr --noacl "$tmp/dmg/cmux.app" "$terminal"
hdiutil detach -quiet "$tmp/dmg"
mounted=0
# Keep this private macOS build separate from a standalone cmux installation.
# It may never replace itself, claim web links, or register as a document handler.
plist="$terminal/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string app.whirlhouse.mac.terminal "$plist"
plutil -replace CFBundleName -string 'Whirlhouse Terminal' "$plist"
plutil -replace CFBundleDisplayName -string 'Whirlhouse Terminal' "$plist"
plutil -replace SUEnableAutomaticChecks -bool NO "$plist"
plutil -replace SUAutomaticallyUpdate -bool NO "$plist"
for key in CFBundleURLTypes CFBundleDocumentTypes SUFeedURL; do
  if plutil -extract "$key" xml1 -o - "$plist" >/dev/null 2>&1; then plutil -remove "$key" "$plist"; fi
done
codesign --force --sign - "$terminal"
codesign --verify --strict --deep "$terminal"
cli="$terminal/Contents/Resources/bin/cmux"
"${isolated[@]}" CMUX_CLI_SENTRY_DISABLED=1 "$cli" new-workspace --help > "$tmp/help"
grep -q -- '--layout' "$tmp/help"
echo "Embedded Node $node, OMP $omp and cmux $cmux ($cpu)."
