#!/usr/bin/env bash
# Start the same pinned local model as the GB10 installer.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
node "$root/deploy/check-gb10.mjs" --stage host
exec bash "$root/deploy/install-gb10-model.sh"
