#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
name=${1:-winter}
fail(){ printf 'Santa Claw: %s\n' "$*" >&2; exit 1; }
[[ $# -le 1 && "$name" =~ ^[a-z][a-z0-9-]{1,18}$ && "$name" != santa-claw-gb10 ]] ||
 fail 'Usage: bash deploy/gb10/install-side-by-side.sh [distinct sandbox name]'
[[ "$(uname -s)" == Linux && "$(uname -m)" == aarch64 && "$(id -u)" != 0 ]] ||
 fail 'Run this on the Spark as the regular workshop user.'
state="${XDG_STATE_HOME:-$HOME/.local/state}/santa-claw"
primary="$state/installation.json"
if [[ -f "$primary" ]]; then
 python3 -c 'import json,sys; v=json.load(open(sys.argv[1])); sys.exit(v.get("sandbox")==sys.argv[2] or v.get("root")==sys.argv[3])' "$primary" "$name" "$root" ||
  fail 'Use a separate checkout and a name different from the primary workshop sandbox.'
fi
node_version=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["node"]["version"])' "$root/config/installer.json")
export PATH="${XDG_DATA_HOME:-$HOME/.local/share}/santa-claw/toolchains/node-v$node_version-linux-arm64/bin:$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"
command -v nemoclaw >/dev/null || fail 'Open a shell with access to the existing NemoClaw CLI.'
command -v flock >/dev/null || fail 'Install util-linux for flock.'

port=${NEMOCLAW_VLLM_PORT:-8000}
[[ "$port" =~ ^[0-9]{4,5}$ ]] && (( 10#$port >= 1024 && 10#$port <= 65535 )) ||
 fail 'Invalid NEMOCLAW_VLLM_PORT.'
model=$(curl --noproxy '*' -fsS --max-time 8 "http://127.0.0.1:$port/v1/models" |
 python3 -c 'import json,sys; rows=json.load(sys.stdin)["data"]; assert len(rows)==1 and rows[0]["id"]; print(rows[0]["id"])') ||
 fail 'Expected one model on the existing local vLLM server. Set NEMOCLAW_VLLM_PORT to its host port.'
[[ "$model" =~ ^[a-zA-Z0-9][a-zA-Z0-9._/:+-]{0,199}$ ]] || fail 'Invalid served model ID.'

instance_state="$state/instances/$name"
mkdir -p -- "$instance_state"
exec 8>"$instance_state/onboard.lock"
flock -n 8 || fail 'Another side-by-side setup is running for this sandbox.'
marker="$instance_state/side-by-side-owner"
inventory=$(nemoclaw list --json 8>&-) || fail 'Cannot read the existing NemoClaw inventory.'
exists=$(python3 -c 'import json,sys; print(int(any(r.get("name")==sys.argv[1] for r in json.load(sys.stdin)["sandboxes"])))' "$name" <<< "$inventory")
if [[ -f "$marker" ]]; then
 [[ "$(cat "$marker")" == "$root" ]] || fail 'Resume from the checkout that started this sandbox.'
elif [[ "$exists" == 1 ]]; then
 fail 'That sandbox already exists. Choose a new name to create a dedicated sandbox.'
else
 printf '%s\n' "$root" > "$marker"
fi

export NEMOCLAW_VLLM_PORT="$port"
if [[ "$exists" == 0 ]]; then
 printf 'Creating OpenClaw sandbox %s using existing vLLM model %s on port %s.\n' "$name" "$model" "$port"
 (
  unset NEMOCLAW_FRESH NEMOCLAW_RECREATE_SANDBOX NEMOCLAW_SERVING_PRESET NEMOCLAW_VLLM_MODEL NEMOCLAW_VLLM_EXTRA_ARGS_JSON
  export NEMOCLAW_PROVIDER=vllm NEMOCLAW_MODEL="$model" NEMOCLAW_INFERENCE_INPUTS=text,image NEMOCLAW_NO_EXPRESS=1
  nemoclaw onboard --name "$name" --agent openclaw
 ) 8>&-
fi

bash "$root/install.sh" --instance "$name" --sandbox "$name" --reuse-existing --manage-reboots --auto-ports 8>&-
