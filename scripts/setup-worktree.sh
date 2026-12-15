#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
main_root=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
mkdir -p public

for assets in org hd; do
  source="$main_root/public/$assets"
  target="public/$assets"

  if [[ -d "$target" ]]; then
    continue
  fi

  if [[ -e "$target" || -L "$target" ]]; then
    printf 'Cannot link assets. Check the existing path %s\n' "$target" >&2
    exit 1
  fi

  if [[ -d "$source" ]]; then
    ln -s "$source" "$target"
  fi
done

if [[ ! -f public/org/world.wdb ]]; then
  printf 'Missing game assets. Extract them into %s/public/org and rerun setup.\n' "$main_root" >&2
  exit 1
fi

npm ci --include=dev --ignore-scripts
