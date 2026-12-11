#!/usr/bin/env bash
# Full local wipe of an installer-owned, default Santa Claw deployment.
set -euo pipefail
unset PYTHONOPTIMIZE

target=$(hostname -s)
sandbox=santa-claw-gb10
gateway=nemoclaw
checkout="$HOME/santa-claw-brev"
data="${XDG_DATA_HOME:-$HOME/.local/share}/santa-claw"
state="${XDG_STATE_HOME:-$HOME/.local/state}/santa-claw"
config="${XDG_CONFIG_HOME:-$HOME/.config}"
bin="${XDG_BIN_HOME:-$HOME/.local/bin}"
hook="$sandbox-shutdown-$(id -u).service"
export PATH="$data/toolchains/node-v22.23.3-linux-arm64/bin:$bin:$PATH"
die() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

[[ $(uname -s) == Linux && $(uname -m) == aarch64 && $(id -u) != 0 ]] ||
  die 'Run on the Spark as the user who installed Santa Claw.'
cd "$HOME"
docker_host=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
[[ "$docker_host" == unix:///var/run/docker.sock || "$docker_host" == unix:///run/docker.sock ]] ||
  die 'Select the local Docker daemon before wiping this Spark.'
docker info >/dev/null
for folder in "$checkout" "$data" "$state" "$config" "$bin"; do
  [[ $(realpath -m -- "$folder") == "$folder" ]] || die "Unexpected path: $folder"
done
[[ ! -e "$data/instances" && ! -e "$state/instances" && ! -e "${XDG_STATE_HOME:-$HOME/.local/state}/santa-claw-portable" ]] ||
  die 'A side-by-side or portable installation needs its own cleanup.'

if [[ -e "$checkout" ]]; then
  origin=$(git -C "$checkout" remote get-url origin)
  [[ ${origin%.git} == https://github.com/Soragi/santa-claw-brev ]] ||
    die 'The checkout does not match Santa Claw Brev.'
fi
registered=''
if command -v nemoclaw >/dev/null; then
  registered=$(nemoclaw list --json | python3 -c 'import json,sys; v=json.load(sys.stdin); names={s["name"] for s in v["sandboxes"]}; assert names <= {"santa-claw-gb10"}, "Other NemoClaw sandboxes exist"; print("\n".join(names))')
fi
wipe_marker="$state/.wipe-approved"
if [[ -e "$state/installation.json" ]]; then
  [[ ! -L "$state/installation.json" ]] || die 'Unexpected installer receipt symlink.'
  python3 -c 'import json,sys; p=json.load(open(sys.argv[1])); assert p.get("root")==sys.argv[2] and p.get("sandbox")=="santa-claw-gb10" and p.get("nativeOwned") is True and p.get("ports",[4310,8000,8080,18789])[2]==8080, "Installer receipt is not for the dedicated default Spark stack"' "$state/installation.json" "$checkout"
elif [[ -e "$wipe_marker" ]]; then
  [[ -f "$wipe_marker" && ! -L "$wipe_marker" && $(<"$wipe_marker") == "$target:$sandbox" ]] ||
    die 'Invalid wipe recovery record.'
elif [[ "$registered" == "$sandbox" && -d "$data/toolchains/node-v22.23.3-linux-arm64" && -f "$checkout/deploy/gb10/cleanup.sh" ]]; then
  # The earlier uninstall may have removed the installer receipt while retaining its private CLI and registry.
  :
else
  die 'A dedicated Santa Claw installation could not be verified.'
fi
challenge=$(python3 - "$state/wipe-challenge" "$data/data/workshop.sqlite" "$checkout/data/workshop.sqlite" <<'PY'
import json, pathlib, re, sqlite3, sys
saved = pathlib.Path(sys.argv[1])
if saved.exists():
    assert not saved.is_symlink() and saved.is_file(), "Unexpected saved challenge path"
    value = saved.read_text().strip()
    assert re.fullmatch(r"santa-grinch-[a-f0-9]{6}",value), "Invalid saved challenge sandbox name"
    print(value)
    sys.exit(0)
for file in map(pathlib.Path,sys.argv[2:]):
    if not file.is_file():
        continue
    with sqlite3.connect(file.as_uri()+"?mode=ro",uri=True) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='grinch_state'").fetchone():
            continue
        row=db.execute("SELECT value FROM grinch_state WHERE id=1").fetchone()
        if row:
            value=json.loads(row[0]).get("sandbox","")
            if value:
                assert re.fullmatch(r"santa-grinch-[a-f0-9]{6}",value), "Invalid challenge sandbox name"
                print(value)
                break
PY
)
gateway_present=0
live_sandboxes=''
if command -v openshell >/dev/null; then
  gateway_present=$(openshell gateway list -o json | python3 -c '
import json, pathlib, sys, urllib.parse
rows=json.load(sys.stdin)
assert isinstance(rows,list) and len(rows)<=1, "Other OpenShell gateways exist"
if rows:
    entry=rows[0]
    assert entry["name"]=="nemoclaw", "Unexpected gateway name"
    url=entry.get("endpoint") or entry.get("gateway_endpoint")
    if not url:
        metadata=pathlib.Path(sys.argv[1])/"openshell"/"gateways"/"nemoclaw"/"metadata.json"
        url=json.loads(metadata.read_text())["gateway_endpoint"]
    endpoint=urllib.parse.urlsplit(url)
    assert endpoint.scheme=="https" and endpoint.hostname in ("127.0.0.1","localhost","::1") and endpoint.port==8080, "Gateway is not the local default NemoClaw gateway"
print(int(bool(rows)))' "$config")
fi
sandbox_names() {
  python3 -c 'import json,sys; v=json.load(sys.stdin); assert not(v.get("next_page_token") or v.get("nextPageToken")), "Incomplete sandbox list"; names={x["name"] for x in v["sandboxes"]}; assert names <= {sys.argv[1],sys.argv[2]}-{""}, "Unknown OpenShell sandbox"; print("\n".join(sorted(names)))' "$sandbox" "$challenge"
}
if [[ "$gateway_present" == 1 ]]; then
  [[ -e "$state/installation.json" || -f "$wipe_marker" ]] ||
    die 'An active gateway requires an installer receipt or a wipe recovery record.'
  live_sandboxes=$(openshell --gateway "$gateway" sandbox list -o json | sandbox_names)
fi
docker_native=$(docker ps -a --filter label=openshell.ai/sandbox-name --format '{{.Names}} {{.Label "openshell.ai/sandbox-name"}}')
while read -r container name; do
  [[ -n "$container" ]] || continue
  [[ "$name" == "$sandbox" || ( -n "$challenge" && "$name" == "$challenge" ) ]] ||
    die "Unknown Docker sandbox: $name"
done <<< "$docker_native"

printf 'Permanently remove Santa Claw, its sandbox data, checkout, and Qwen caches on %s.\n' "$target"
printf 'Type WIPE %s to continue: ' "$target"
read -r answer </dev/tty
[[ "$answer" == "WIPE $target" ]] || die 'Cancelled.'

mkdir -p -- "$state"
if [[ ! -e "$wipe_marker" ]]; then
  (umask 077; set -o noclobber; printf '%s:%s\n' "$target" "$sandbox" > "$wipe_marker")
fi
# Keep the verified challenge name if a retry is needed after app data is removed.
if [[ -n "$challenge" && ! -e "$state/wipe-challenge" ]]; then
  (umask 077; set -o noclobber; printf '%s\n' "$challenge" > "$state/wipe-challenge")
fi
images=(nvcr.io/nvidia/vllm@sha256:9204569b17ee4c0eff75194b8e6e458479c8aee18953b5ab9cf359fcdac659e2)
for name in santa-claw-qwen36 santa-claw-qwen38 santa-claw-qwen4 $(awk '{print $1}' <<< "$docker_native"); do
  if image=$(docker container inspect --format '{{.Image}}' "$name" 2>/dev/null); then
    images+=("$image")
  fi
done
# This removes the Gift Shop before any OpenShell network teardown.
if [[ -f "$checkout/deploy/gb10/cleanup.sh" ]]; then
  git -C "$checkout" diff --quiet HEAD -- deploy/gb10/cleanup.sh ||
    die 'The checkout cleanup script has local edits.'
  printf 'DELETE\n' | bash "$checkout/deploy/gb10/cleanup.sh" --purge-models
else
  [[ -z $(docker ps -a --format '{{.Names}}' | awk '/^santa-claw-(giftshop|qwen(36|38|4))$/') &&
     ! -e "$config/systemd/user/$sandbox.service" && ! -e "/etc/systemd/system/$hook" ]] ||
    die 'Restore the Santa Claw checkout so its managed cleanup can run.'
fi

if [[ "$gateway_present" == 1 ]]; then
  while read -r name; do
    [[ -n "$name" ]] || continue
    openshell --gateway "$gateway" sandbox delete "$name"
  done <<< "$live_sandboxes"
  for attempt in {1..15}; do
    remaining=$(openshell --gateway "$gateway" sandbox list -o json | sandbox_names)
    [[ -z "$remaining" ]] && break
    sleep 2
  done
  [[ -z "$remaining" ]] || die 'OpenShell still lists workshop sandboxes.'
  openshell gateway destroy -g "$gateway"
fi
gateway_unit="$config/systemd/user/nemoclaw-openshell-gateway.service"
if [[ -f "$gateway_unit" ]]; then
  grep -Fxq '# NEMOCLAW_MANAGED_OPENSHELL_GATEWAY=1' "$gateway_unit" ||
    die 'The gateway service is not marked as NemoClaw-managed.'
  systemctl --user disable --now nemoclaw-openshell-gateway.service
  rm -- "$gateway_unit"
  systemctl --user daemon-reload
fi
# A previous uninstall can leave Docker sandbox containers after the gateway is gone.
while read -r container name; do
  [[ -n "$container" ]] || continue
  if image=$(docker container inspect --format '{{.Image}}' "$container" 2>/dev/null); then
    images+=("$image")
    docker rm -f "$container"
  fi
done <<< "$docker_native"
[[ -z $(docker ps -a --filter label=openshell.ai/sandbox-name -q) ]] ||
  die 'An OpenShell container remains.'
for volume in "nemoclaw-openclaw-state-v1-$sandbox" "openshell-cluster-$gateway"; do
  if docker volume inspect "$volume" >/dev/null 2>&1; then docker volume rm "$volume"; fi
done
if docker network inspect openshell-docker >/dev/null 2>&1; then
  [[ $(docker network inspect --format '{{index .Labels "openshell.ai/managed-by"}} {{len .Containers}}' openshell-docker) == 'openshell 0' ]] ||
    die 'The OpenShell network is still in use or its owner is unknown.'
  docker network rm openshell-docker
fi
for image in "${images[@]}"; do
  if docker image inspect "$image" >/dev/null 2>&1; then
    docker image rm "$image" || printf 'Kept Docker image %s because Docker refused removal.\n' "$image"
  fi
done

# These are the exact Santa-managed model directories, including earlier profiles.
for repo in nvidia/Qwen3.6-35B-A3B-NVFP4 nvidia/Qwen3.8-27B-NVFP4 Qwen/Qwen4-35B-A3B-FP8; do
  cache="models--${repo//\//--}"
  rm -rf -- "$HOME/.cache/huggingface/hub/$cache" "$HOME/.cache/huggingface/hub/.locks/$cache" "$HOME/models/${repo#*/}"
done
rm -f -- "$bin"/{nemoclaw,nemoclaw-acp,nemohermes,nemo-deepagents,openshell,openshell-gateway,openshell-sandbox,openshell-driver-vm}
rm -rf -- "$checkout" "$data" "$state" "$HOME/.nemoclaw" "$config/$sandbox" "$config/nemoclaw" "$config/openshell" \
  "${XDG_STATE_HOME:-$HOME/.local/state}/nemoclaw" "${XDG_STATE_HOME:-$HOME/.local/state}/openshell/gateway" \
  "${XDG_STATE_HOME:-$HOME/.local/state}/openshell/tls"
python3 - <<'PY'
from pathlib import Path
import re
for name in (".bashrc", ".profile", ".zshrc"):
    p = Path.home() / name
    if p.is_file() and not p.is_symlink():
        original = p.read_text()
        updated = re.sub(r"(?ms)^# NemoClaw PATH setup\n.*?^# end NemoClaw PATH setup\n?", "", original)
        if updated != original:
            p.write_text(updated)
PY
hash -r
listeners=$(ss -H -ltn '( sport = :4310 or sport = :8000 or sport = :8080 or sport = :18789 )')
[[ -z "$listeners" ]] || { printf '%s\n' "$listeners"; die 'A process still owns a default workshop port.'; }
if command -v nemoclaw >/dev/null || command -v openshell >/dev/null; then
  die 'A CLI from another installation is still on PATH.'
fi
printf 'Santa Claw cleanup complete on %s.\n' "$target"
