# Install Santa Claw on DGX Spark

Use a **128 GB DGX Spark (GB10)** with first-time system setup complete, at least **100 GiB of free disk space**, and internet access. Sign in as a regular user with sudo access. The installer sets up NemoClaw, OpenShell, OpenClaw, and the Village. Qwen 3.6 runs on the Spark with a 64K context window and requires no Build API key.

## 1. Download the workshop handout

[Download the GB10 developer handout (PDF)](santa-claw-gb10-developer-handout.pdf?raw=true) and save it on your Spark before the workshop. It covers the setup checks and the Open Hackathon.

## 2. Set up Santa Claw

If your workshop Spark already has Santa Claw installed, use the handout to check the running services, then go to [step 3](#3-open-the-village-and-openclaw).

### Download

Run these commands in a **Spark terminal**.

```bash
if ! command -v git >/dev/null || ! command -v curl >/dev/null; then
  sudo apt-get update && sudo apt-get install -y git curl
fi
cd "$HOME" &&
  git clone https://github.com/Soragi/santa-claw-brev.git &&
  cd santa-claw-brev
```

### Install

Start the installer in the same terminal.

```bash
bash install.sh
```

Type **y** at the install prompt and enter your Spark password if sudo asks for it. The first run downloads model weights and container images. Keep the terminal open until **Santa Claw is ready** appears.

If you install over SSH and disconnect, reconnect to the Spark and rerun `bash install.sh` from the same checkout. The installer reattaches to the running setup or resumes the interrupted installation.

<details>
<summary>Optional preflight or model download</summary>

If Docker is already installed, these commands verify Docker and GPU access before setup.

```bash
docker ps
docker run --rm --runtime=nvidia --gpus all ubuntu nvidia-smi
```

If Docker is missing, continue with the installer. To download the model weights and vLLM image ahead of setup, run this command from the checkout as the user who will install Santa Claw.

```bash
bash install.sh --prefetch-model
```

Run `bash install.sh` afterward. The installer reuses the [pinned model files](../../config/installer.json) and resumes partial downloads. Setup still needs internet access to install the remaining components.

</details>

## 3. Open the Village and OpenClaw

The installer prints two URLs. **Santa Claw Village** is where you build and deploy agents. **OpenClaw Dashboard** is the native agent interface. Keep the OpenClaw URL private because it contains an access token.

- **On the Spark**, open the printed URLs in your browser.
- **On your laptop**, open a separate laptop terminal and run the printed SSH forwarding command. Replace `YOUR_SPARK` with your Spark hostname or SSH alias. If you use an alias that already specifies your username, replace the entire `username@YOUR_SPARK` destination with that alias. Leave the tunnel running and open both printed URLs in your laptop browser.

In the Village, design a Claw and save its Workshop configuration. Complete the OpenShell checks and [external access exercise](../../docs/openshell-village.md#workshop-gate-exercise). For a real test, give the Claw file access and ask it to calculate **23 × 17** and save the result. Check that the file contains **391**, then deploy the Claw.

For an existing sandbox on a non-default NemoClaw gateway port, use the same `NEMOCLAW_GATEWAY_PORT` in the Village service settings. Set `SANTA_OPENSHELL_GATEWAY` as well if your gateway has a custom name.

<details>
<summary>Find the links or installer output later</summary>

Run this in a Spark terminal under the account that installed Santa Claw.

```bash
workshop_env="$HOME/.config/santa-claw-gb10/workshop.env"
(
  set -a
  . "$workshop_env"
  printf 'Santa Claw Village: http://127.0.0.1:%s/santa/\n' "$PORT"
  nemoclaw "$SANTA_SANDBOX" dashboard-url --quiet
)
```

This command shows the latest installer output while the tmux session is still available.

```bash
tmux capture-pane -p -t santa-gb10-setup -S -80
```

Keep terminal output private if it contains the OpenClaw access link.

</details>

## After a reboot

On an installer-managed Spark, OpenClaw and the Village start automatically. Allow a few minutes for Qwen to load. Reopen the links and reconnect the SSH tunnel if you use a laptop.

## Troubleshooting

### Setup stops or the Village does not open

- **Another Santa installer is already running.** On the Spark, run `tmux attach -t santa-gb10-setup` to see its progress.
- **The model download stopped.** Restore the connection and rerun the original install or prefetch command from the same checkout.
- **The model runs out of memory.** Run `nvidia-smi` to check for other GPU workloads. Stop only workloads you own and have finished using, then retry. The managed profile needs roughly 49 GiB available to CUDA at startup.
- **Docker permission or an unsafe npm path.** See the [GB10 operator guide](../../docs/gb10-setup.md).
- **Setup finished but the page is unavailable.** Check the app on the Spark and confirm your laptop tunnel points to that Spark. Use these commands for service status and logs.

```bash
curl -sS http://127.0.0.1:4310/santa/api/ready
systemctl --user status santa-claw-gb10 --no-pager
journalctl --user -b -u santa-claw-gb10 -n 40 --no-pager
```

Substitute the Village port and service name for a separate installation. The readiness check returns HTTP 200 when the database, model, and OpenShell are ready.

### A port is occupied or another OpenClaw deployment is already running

On a new installation with a port conflict, use `bash install.sh --auto-ports`. Use the printed URLs. An existing installation keeps its saved ports. For a new installation, `--revoke-port` selects the original defaults again.

If the Spark already runs NemoClaw, OpenClaw, and local vLLM, the side-by-side installer can reuse that runtime and create a separate sandbox, Village service, and data directory. Run these commands as the user who manages the existing runtime.

```bash
cd "$HOME" &&
  git clone https://github.com/Soragi/santa-claw-brev.git santa-claw-winter &&
  cd santa-claw-winter &&
  bash deploy/gb10/install-side-by-side.sh winter
```

- **Expected one served model.** Check `curl -fsS http://127.0.0.1:8000/v1/models`. If vLLM uses another port, pass it with `NEMOCLAW_VLLM_PORT=8010 bash deploy/gb10/install-side-by-side.sh winter`, replacing `8010` with the actual port.
- **The sandbox name is taken.** Run `nemoclaw list` and choose an unused name. To resume an interrupted setup, use the same name and checkout as before.
- **A laptop port is taken.** In the printed SSH command, change the first port in the relevant `-L` argument and use that local port in the browser.

For an existing local sandbox or a manually served model, see the [GB10 operator guide](../../docs/gb10-setup.md).

### NemoClaw works over SSH but the Spark terminal says command not found

The Spark desktop terminal may start Bash with a different `PATH` than an SSH login. Run these commands in the desktop terminal.

```bash
bash -l
command -v nemoclaw
```

If the command prints a path, use that login shell for NemoClaw commands. See the [operator guide](../../docs/gb10-setup.md) if the path is still missing.

### RESET ALL asks for OpenClaw approval

RESET ALL needs administrator access to remove native OpenClaw agents. The installer or reset dialog shows the pending request ID.

1. Open **OpenClaw Dashboard → Settings → Connections → Devices**.
2. In **Pending approval**, approve the matching request for the local CLI device. This grants that CLI administrator access in the sandbox.
3. In the Village, return to **Settings → RESET ALL** or **Retry RESET ALL**.

If the request has expired, confirm RESET ALL again to generate a new request.

### Complete wipe

Use the [complete wipe script](wipe-dedicated-spark.sh) on a dedicated Spark to remove the Village, agents, challenge progress, dedicated native runtime, Santa-managed Qwen cache, and the checkout. Export any agents you want to keep first.

Run these commands on the dedicated Spark.

```bash
cd "$HOME/santa-claw-brev"
bash deploy/gb10/wipe-dedicated-spark.sh
```

Type the exact `WIPE <hostname>` confirmation shown. The script checks ownership and stops if it finds a shared gateway or another workshop.

### Reset for a clean reinstall with the model cached

Choose this option to remove the workshop and its dedicated native runtime while keeping the checkout, pinned Qwen weights, and vLLM image.

```bash
cd "$HOME/santa-claw-brev"
bash deploy/gb10/cleanup.sh --reset-for-reinstall --dry-run
bash deploy/gb10/cleanup.sh --reset-for-reinstall
```

Type `RESET`, then run `bash install.sh` after cleanup succeeds. To remove only the Village or reuse a native sandbox, see [installer options](../../docs/one-command-install.md).
