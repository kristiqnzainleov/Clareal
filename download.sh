#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p model
cd model
model=Clareal-12B-v3-Q4_K_M.gguf
vision=mmproj-gemma-4-12B-it-BF16.gguf
if [[ -e "$model" || -e "$vision" ]]; then
  echo "Checking existing files. Move incomplete files aside before retrying."
  shasum -a 256 -c ../SHA256SUMS
  exit
fi
stage=$(mktemp -d .download.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
(
  cd "$stage"
  gh release download v3 -R kristiqnzainleov/Clareal -p '*.gguf*'
  cat "$model".part-a{a,b,c,d,e,f,g,h} > "$model"
  shasum -a 256 -c ../../SHA256SUMS
  mv "$model" "$vision" ..
)
