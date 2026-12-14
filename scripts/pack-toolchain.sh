#!/usr/bin/env bash
# Rebuild the Linux x86_64 CI archives from the reviewed MoonBit installation.
# Verify against the committed pin before considering a release.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
source_dir=${MOON_HOME:-"$HOME/.moon"}
out=$(mktemp -d)
cd "$root"
node scripts/check-toolchain.mjs
asset() {
  node -p "require('./.moonbit-toolchain.json').release.$1"
}
options=(--sort=name --mtime=@0 --owner=0 --group=0)
tar "${options[@]}" --exclude=lib/core -czf "$out/$(asset moonAsset)" \
  -C "$source_dir" bin/moon bin/moonc bin/moonrun bin/moonfmt bin/mooninfo bin/internal/tcc include lib
tar "${options[@]}" --exclude=_build --exclude=.mooncakes -czf "$out/$(asset coreAsset)" \
  -C "$source_dir/lib" core
for component in moon core; do
  printf '%s  %s\n' "$(asset "${component}Sha256")" "$out/$(asset "${component}Asset")" | sha256sum --check
done
echo "MOONBIT_ASSET_DIR=$out"
