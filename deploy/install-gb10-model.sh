#!/usr/bin/env bash
set -euo pipefail
umask 077

checkout=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
name=santa-claw-qwen36
mode=${1:-start}
[[ $# -le 1 && ( "$mode" = start || "$mode" = --prefetch ) ]] || {
 echo 'Usage: install-gb10-model.sh [--prefetch]' >&2
 exit 2
}
model_spec=()
while IFS= read -r value; do
 model_spec+=("$value")
done < <(python3 - "$checkout/config/installer.json" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    config = json.load(source)
model = config['managedModel']
args = config['serveArguments']
context = args[args.index('--max-model-len') + 1]
print(model['repository'], model['revision'], model['image'], context, *args, sep='\n')
PY
)
repo=${model_spec[0]}
revision=${model_spec[1]}
image=${model_spec[2]}
context=${model_spec[3]}
[[ "$repo" =~ ^[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+$ && "$revision" =~ ^[0-9a-f]{40}$ && "$image" =~ @sha256:[0-9a-f]{64}$ ]]
cache="$HOME/.cache/huggingface"
repo_cache="hub/models--${repo//\//--}"
snapshot="$repo_cache/snapshots/$revision"
owner_label=io.santa-claw.gb10.model-revision

cached_weights_ready(){
 python3 - "$cache/$snapshot" <<'CACHE'
import json
import sys
from pathlib import Path

snapshot = Path(sys.argv[1])
try:
    index = json.loads((snapshot / "model.safetensors.index.json").read_text())
    shards = set(index["weight_map"].values())
    if not shards or any(Path(name).name != name or not name.endswith(".safetensors") for name in shards):
        raise ValueError("Invalid weight map")
    files = shards | {
        "model.safetensors.index.json",
        "chat_template.jinja",
        "config.json",
        "generation_config.json",
        "hf_quant_config.json",
        "preprocessor_config.json",
        "tokenizer.json",
        "tokenizer_config.json",
        "video_preprocessor_config.json",
        "vocab.json",
    }
    sys.exit(not all((snapshot / name).is_file() and (snapshot / name).stat().st_size > 0 for name in files))
except (OSError, ValueError, KeyError, AttributeError, TypeError):
    sys.exit(1)
CACHE
}

prepare_model(){
 if docker image inspect "$image" >/dev/null 2>&1; then
  echo 'Reusing the pinned vLLM image from the Docker cache.'
 else
  docker pull "$image"
 fi
 if cached_weights_ready; then
  echo "Reusing the pinned $repo weights from $cache."
  return
 fi
 # Xet may leave reconstructed partials. HTTP resume needs a contiguous byte
 # prefix, so keep legacy partials apart from downloads made by this installer.
 local model_cache="$cache/$repo_cache" partial archive='' attempt status
 mkdir -p "$model_cache"
 if [ ! -f "$model_cache/.santa-claw-http-download-v1" ]; then
  for partial in "$model_cache"/blobs/*.incomplete; do
   [ -f "$partial" ] || continue
   if [ -z "$archive" ]; then archive=$(mktemp -d "$model_cache/.xet-partials.XXXXXX"); fi
   mv -- "$partial" "$archive/"
  done
  : > "$model_cache/.santa-claw-http-download-v1"
  if [ -n "$archive" ]; then echo "Kept previous Xet partial files in $archive."; fi
 fi
 for attempt in 1 2 3; do
  echo "Downloading missing files for $repo over HTTP (attempt $attempt of 3)."
  if docker run --rm --pull=never --user "$(id -u):$(id -g)" -e HF_HOME=/cache \
      -e HF_HUB_DISABLE_XET=1 -e HF_HUB_DOWNLOAD_TIMEOUT=60 -e HF_HUB_ETAG_TIMEOUT=30 \
      -e HF_HUB_VERBOSITY=error -v "$cache:/cache" --entrypoint python3 "$image" \
      -c 'import sys
from huggingface_hub import snapshot_download

try:
    snapshot_download(sys.argv[1], revision=sys.argv[2], max_workers=2)
except Exception as error:
    # Error strings can contain signed CDN URLs. Keep the diagnostic concise.
    response = getattr(error, "response", None)
    status = f", HTTP {response.status_code}" if response is not None else ""
    sys.exit(f"Hugging Face download failed ({type(error).__name__}{status}).")
' "$repo" "$revision"; then
   if cached_weights_ready; then return 0; fi
   echo 'Santa Claw: The pinned Qwen snapshot is still incomplete.' >&2
  else
   status=$?
   if [ "$status" -eq 130 ] || [ "$status" -eq 143 ]; then return "$status"; fi
  fi
  if [ "$attempt" -lt 3 ]; then sleep "$((attempt * 5))"; fi
 done
 echo 'Santa Claw: Qwen download did not complete. Rerun bash install.sh to resume from the cache.' >&2
 return 1
}

if [ "$mode" = --prefetch ]; then
 prepare_model
 echo 'The pinned Qwen model and vLLM image are staged. Run bash install.sh to start Santa Claw.'
 exit 0
fi

model_path="/root/.cache/huggingface/$snapshot"
existing_id=''
if existing_id=$(docker container inspect --format '{{.Id}}' "$name" 2>/dev/null); then
 existing=$(docker inspect --format '{{index .Config.Labels "io.santa-claw.gb10.model-revision"}} {{.Config.Image}}' "$existing_id")
 if [ "$existing" != "$revision $image" ]; then
  echo "Santa Claw: $name already exists with a different image or revision. Its configuration was preserved." >&2
  exit 1
 fi
 command=$(docker inspect --format '{{if .Config.Cmd}}{{index .Config.Cmd 0}}{{end}}' "$existing_id")
 if [ "$command" = "$model_path" ]; then
  # The first Qwen 3.6 installer passed a model directory as an executable.
  # Replace only that installer-owned container. The mounted cache is untouched.
  echo 'Replacing the installer-owned Qwen container with its corrected startup command.'
  docker rm -f "$existing_id" >/dev/null
  existing_id=''
 elif [ "$command" != /usr/local/bin/vllm ]; then
  echo "Santa Claw: $name has an unexpected startup command. Its configuration was preserved." >&2
  exit 1
 fi
fi
if [ -n "$existing_id" ]; then
 docker start "$existing_id" >/dev/null
else
 if [ -n "$(ss -H -ltn 'sport = :8000')" ]; then
  echo 'Santa Claw: port 8000 is already in use. The other service was preserved.' >&2
  exit 1
 fi
 # Match the pinned OpenShell Docker driver's bridge setup and host gateway alias.
 if ! docker network inspect openshell-docker >/dev/null 2>&1; then
  docker network create --driver bridge --attachable --label openshell.ai/managed-by=openshell openshell-docker >/dev/null
 fi
 [ "$(docker network inspect openshell-docker --format '{{.Driver}}')" = bridge ]
 bridge=$(docker network inspect openshell-docker --format '{{range .IPAM.Config}}{{println .Gateway}}{{end}}' | awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ {print;exit}')
 [[ "$bridge" =~ ^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.) ]] || { echo 'Santa Claw: could not identify a private Docker bridge gateway.' >&2; exit 1; }
 prepare_model
 docker run -d --init --pull=never --name "$name" --label "$owner_label=$revision" --restart unless-stopped \
  --gpus all --ipc=host --ulimit memlock=-1 --ulimit stack=67108864 \
  -p 127.0.0.1:8000:8000 -p "$bridge:8000:8000" \
  -v "$cache:/root/.cache/huggingface:ro" -e HF_HUB_OFFLINE=1 "$image" \
  /usr/local/bin/vllm serve "$model_path" --host 0.0.0.0 --port 8000 \
  --served-model-name "$repo" "${model_spec[@]:4}" \
  --dtype auto --quantization modelopt --kv-cache-dtype fp8 \
  --attention-backend flashinfer --moe-backend marlin --load-format fastsafetensors \
  --enable-chunked-prefill --async-scheduling --enable-prefix-caching \
  --enable-auto-tool-choice --tool-call-parser qwen3_coder --reasoning-parser qwen3 >/dev/null
fi
echo "Waiting for $repo on vLLM. First startup can take several minutes."
for ((attempt=0; attempt<180; attempt++)); do
 if curl --noproxy '*' -fs --max-time 4 http://127.0.0.1:8000/v1/models | python3 -c '
import json, sys
try:
    sys.exit(not any(row.get("id") == sys.argv[1] and row.get("max_model_len") == int(sys.argv[2])
                     for row in json.load(sys.stdin)["data"]))
except (ValueError, KeyError, TypeError):
    sys.exit(1)
' "$repo" "$context"; then exit 0; fi
 if [ "$(docker inspect --format '{{.State.Status}}' "$name")" = exited ] ||
    [ "$(docker inspect --format '{{.RestartCount}}' "$name")" -ge 3 ]; then break; fi
 if (( attempt % 6 == 0 )); then echo "Still waiting for Qwen ($((attempt * 5))s)"; fi
 sleep 5
done
echo "Santa Claw: Qwen did not become ready. Last vLLM diagnostics:" >&2
docker inspect --format 'status={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}} restarts={{.RestartCount}}' "$name" >&2 || true
docker logs --tail 30 "$name" 2>&1 | sed -E 's@https?://[^[:space:]]+@[URL redacted]@g' >&2 || true
exit 1
