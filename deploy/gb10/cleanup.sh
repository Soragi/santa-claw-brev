#!/usr/bin/env bash
set -euo pipefail
umask 077

usage() {
 cat <<'USAGE'
Usage: bash deploy/gb10/cleanup.sh [--dry-run] [--purge-models]

Remove the GB10 Village service and its workshop data.
--dry-run       Show what will be removed.
--purge-models  Also remove the Santa-managed Qwen 4, 3.6 and 3.8 containers and weights.
USAGE
}

fail() { printf 'Santa Claw: %s\n' "$*" >&2; exit 1; }
dry_run=0
purge_models=0
for option in "$@"; do
 case "$option" in
  --dry-run) dry_run=1 ;;
  --purge-models) purge_models=1 ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; fail "Unknown option $option" ;;
 esac
done

[[ "$(uname -s)" == Linux && "$(uname -m)" =~ ^(aarch64|arm64)$ && "$(id -u)" != 0 ]] ||
 fail 'Run this on the GB10 as the user who installed the Village.'

checkout="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
data_root="${XDG_DATA_HOME:-$HOME/.local/share}/santa-claw"
state_root="${XDG_STATE_HOME:-$HOME/.local/state}/santa-claw"
portable_root="${XDG_STATE_HOME:-$HOME/.local/state}/santa-claw-portable"
config="$HOME/.config/santa-claw-gb10"
unit='santa-claw-gb10.service'
unit_file="$HOME/.config/systemd/user/$unit"
hook="santa-claw-gb10-shutdown-$(id -u).service"
receipt="$state_root/installation.json"
[[ ! -L "$state_root" && ! -L "$state_root/install.lock" ]] || fail 'Unexpected link in the installer state directory.'
if (( ! dry_run )); then
 mkdir -p -- "$state_root"
 exec 9>"$state_root/install.lock"
 flock -n 9 || fail 'Another Santa installer or cleanup is running.'
fi

workshop_data=$(python3 - "$checkout" "$receipt" "$config/workshop.env" "$data_root" "$portable_root" "$unit_file" <<'PY'
import json
import sys
from pathlib import Path

root, receipt, env, data, portable, unit = map(Path, sys.argv[1:])
for source in (receipt, env, unit):
    if source.resolve() != source:
        sys.exit(f'Unexpected link in Santa Claw installation files: {source.name}')
try:
    installation = {}
    if receipt.is_file():
        installation = json.loads(receipt.read_text())
        if installation.get('schema') != 1 or installation.get('root') != str(root):
            sys.exit('Run cleanup from the checkout recorded by the GB10 installer.')
    expected = 'WorkingDirectory=' + str(root).replace('%', '%%')
    if unit.is_file() and expected not in unit.read_text().splitlines():
        sys.exit('The Village service belongs to another checkout.')
    target = data / 'data' if installation or not unit.is_file() else root / 'data'
    if env.is_file():
        for line in env.read_text().splitlines():
            if line.startswith('SANTA_DATA='):
                value = line.split('=', 1)[1]
                target = Path(json.loads(value) if value.startswith('"') else value)
    allowed = {data / 'data', root / 'data'}
    if target == portable / 'data':
        launcher = json.loads((portable / 'launcher.json').read_text())
        if launcher.get('root') != str(root) or not installation or launcher.get('sandbox') != installation.get('sandbox'):
            sys.exit('The portable data directory belongs to a different installation.')
        if launcher.get('pid'):
            sys.exit('Run ./santa-claw stop before removing the portable workshop data.')
        allowed.add(portable / 'data')
    if target not in allowed or not target.is_absolute() or target.resolve() != target:
        sys.exit('The workshop data path could not be verified. No data was removed.')
    print(target)
except (OSError, ValueError, TypeError, AttributeError) as exc:
    sys.exit(f'Could not read the Santa Claw installation metadata: {exc}')
PY
) || fail 'Could not verify the workshop data directory.'

printf 'Remove the GB10 Village service, Gift Shop container and workshop data at %s.\n' "$workshop_data"
if (( purge_models )); then
 echo 'Also remove Santa-managed Qwen 4, 3.6 and 3.8 containers and their local weight caches.'
else
 echo 'Keep the Qwen servers and model weights for a reinstall.'
fi
echo 'Keep the source checkout, NemoClaw and its native sandboxes.'
if (( dry_run )); then exit 0; fi

printf 'This deletes Village agents and challenge progress. Type DELETE to continue: '
read -r answer && [[ "$answer" == DELETE ]] || fail 'Cleanup cancelled.'
docker info >/dev/null || fail 'Docker access is required.'

containers=()
if docker container inspect santa-claw-giftshop >/dev/null 2>&1; then
 label=$(docker inspect --format '{{index .Config.Labels "santa-claw.managed"}}' santa-claw-giftshop)
 [[ "$label" == giftshop ]] || fail 'The Gift Shop container does not belong to Santa Claw.'
 containers+=(santa-claw-giftshop)
fi
if (( purge_models )); then
 for container in santa-claw-qwen36 santa-claw-qwen38 santa-claw-qwen4; do
  case "$container" in
   santa-claw-qwen4) revision=4d35041fcd017a5608bd83bb65388757919d029c ;;
   santa-claw-qwen36) revision=491c2f1ea524c639598bf8fa787a93fed5a6fbce ;;
   santa-claw-qwen38) revision=482ca0f3832238542f8f5295dde86b5f22711d80 ;;
  esac
  if docker container inspect "$container" >/dev/null 2>&1; then
   label=$(docker inspect --format '{{index .Config.Labels "io.santa-claw.gb10.model-revision"}}' "$container")
   [[ "$label" == "$revision" ]] || fail "The $container container does not belong to this installer."
   containers+=("$container")
  fi
 done
fi

has_hook=0
if header=$(systemctl cat "$hook" 2>/dev/null); then
 [[ "$header" == *"# Santa Claw managed shutdown hook for uid $(id -u), sandbox "* ]] ||
  fail 'The shutdown hook does not belong to Santa Claw.'
 sudo -v
 has_hook=1
fi
if [[ -f "$unit_file" ]]; then
 systemctl --user disable --now "$unit"
 rm -f -- "$unit_file"
 systemctl --user daemon-reload
fi
if (( has_hook )); then
 sudo systemctl disable --now "$hook"
 sudo rm -f -- "/etc/systemd/system/$hook"
 sudo systemctl daemon-reload
fi
if [[ -n "${containers[0]:-}" ]]; then
 for container in "${containers[@]}"; do
  docker rm -f "$container"
 done
fi

if (( purge_models )); then
 rm -rf -- "$HOME/.cache/huggingface/hub/models--Qwen--Qwen4-35B-A3B-FP8" \
   "$HOME/.cache/huggingface/hub/.locks/models--Qwen--Qwen4-35B-A3B-FP8"
 for model in Qwen3.6-35B-A3B-NVFP4 Qwen3.8-27B-NVFP4; do
  rm -rf -- "$HOME/models/$model" \
    "$HOME/.cache/huggingface/hub/models--nvidia--$model" \
    "$HOME/.cache/huggingface/hub/.locks/models--nvidia--$model"
 done
fi

if docker network inspect openshell-docker >/dev/null 2>&1; then
 label=$(docker network inspect --format '{{index .Labels "openshell.ai/managed-by"}}' openshell-docker)
 endpoints=$(docker network inspect --format '{{len .Containers}}' openshell-docker)
 if [[ "$label" == openshell && "$endpoints" == 0 ]] &&
    ! docker container inspect santa-claw-qwen4 >/dev/null 2>&1 &&
    ! docker container inspect santa-claw-qwen36 >/dev/null 2>&1 &&
    ! docker container inspect santa-claw-qwen38 >/dev/null 2>&1 &&
    ! docker container inspect nemoclaw-vllm >/dev/null 2>&1; then
  docker network rm openshell-docker
 else
  echo 'Kept the OpenShell network for retained resources.'
 fi
fi

rm -rf -- "$workshop_data"
rm -f -- "$config/workshop.env" "$receipt" "$state_root/start-sandbox-next-boot"
echo 'Santa Claw GB10 cleanup complete.'
