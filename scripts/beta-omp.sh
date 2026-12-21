#!/usr/bin/env bash
# Local beta profile. Never replace an installed OMP or the shipped lockfile.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
profile="$root/.spin-beta"
version=19.8.6
export SPIN_OMP_BIN="$profile/node_modules/.bin/omp"
export SPIN_ROOT="$root"
if [[ ${1:-} == setup ]]; then
  command -v bun >/dev/null
  node - "$(bun --version)" <<'NODE'
const [a,b,c]=process.argv[2].split('.').map(Number);
if (!(a>1 || (a===1 && (b>4 || (b===4 && c>=4))))) throw Error('Bun >=1.4.4 required');
NODE
  mkdir -p "$profile"
  cd "$profile"
  printf '{"private":true,"dependencies":{"@oh-my-pi/pi-coding-agent":"%s"}}\n' "$version" > package.json
  if [[ ! -f package-lock.json ]]; then
    npm install --ignore-scripts --package-lock-only --no-fund
  fi
  npm audit --omit=dev --audit-level=high
  npm ci --omit=dev --ignore-scripts --no-fund
  "$SPIN_OMP_BIN" --help | grep -- '--config' >/dev/null || { echo "OMP --config unavailable" >&2; exit 1; }
  "$SPIN_OMP_BIN" --version
  exit
fi
[[ -x "$SPIN_OMP_BIN" ]] || { echo 'Run bash scripts/beta-omp.sh setup first' >&2; exit 1; }
exec "$root/scripts/spin" "$@"
