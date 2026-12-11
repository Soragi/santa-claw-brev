# Get Santa Claw running on a new GB10

Start with a Spark that has finished first-time setup and is connected to the internet. Open **Terminal on the Spark** and sign in as your regular user. Have your administrator password handy. The first install can take a while because it downloads Qwen and the software that runs it.

## 1. Download Santa Claw

Copy this into the Spark terminal:

```bash
if ! command -v git >/dev/null || ! command -v curl >/dev/null; then
  sudo apt-get update && sudo apt-get install -y git curl
fi
cd "$HOME" &&
  git clone https://github.com/Soragi/santa-claw-brev.git &&
  cd santa-claw-brev
```

## 2. Set up Qwen and Santa Claw

This setup runs Qwen locally in vLLM and uses OpenClaw. You can install and use it without an NVIDIA Build API key.

### 128 GB Spark

Paste this in the same terminal, then type **y** when asked to continue:

```bash
bash install.sh
```

Enter your Spark password when setup asks for sudo. The installer starts **Qwen 3.6 35B-A3B NVFP4 with a 65,536-token context (64K)**, sets up OpenClaw, and starts the Village. Wait for **Santa Claw is ready**.

If you install over SSH, setup runs inside tmux and offers to install it if missing. If SSH drops, reconnect, go back to the repository, and run `bash install.sh` again to reattach to the same setup.

<details>
<summary>Optional: download Qwen before installing</summary>

After cloning the repository, run this as the same Spark user who will install Santa Claw:

```bash
bash install.sh --prefetch-model
```

This stages the exact Qwen weights and vLLM image. When it finishes, run `bash install.sh`. The installer starts vLLM using the cached snapshot and image. If you already downloaded Qwen yourself, it reuses a complete snapshot of the [pinned revision](../../config/installer.json) under `$HOME/.cache/huggingface/hub` and downloads any missing files. The rest of the workshop still needs internet access during installation. The installer shows bytes downloaded for each file and resumes from the saved offset after a connection drop. If it exits after repeated connection failures, restore the internet connection and rerun the same command to reuse the partial files.

If your own vLLM server is already serving `nvidia/Qwen3.6-35B-A3B-NVFP4` on port `8000`, the installer can reuse it and checks local tool calling and vision. The server must be reachable from OpenShell and must start on boot if you want automatic recovery.

</details>

## 3. Open the Village and OpenClaw Dashboard

At the end of setup, the installer prints both links and a laptop SSH forwarding command. With `bash install.sh --auto-ports`, a new installation checks for occupied ports and saves available alternatives for subsequent starts. Plain `bash install.sh` or `bash install.sh --revoke-port` uses the original defaults for a new installation. An existing installation keeps its saved ports. For a second Village, use a separate checkout and an existing, dedicated OpenClaw sandbox backed by local vLLM. For example, with a sandbox named `winter`, run `bash install.sh --instance winter --sandbox winter --reuse-existing --manage-reboots --auto-ports`. This creates a separate Village service and data directory. It shares the existing native runtime and inference service. The settings file for that Village is `~/.config/santa-claw-gb10-winter/workshop.env`. To see both links again, run this in a new **Spark terminal** as the user who installed Santa Claw:

```bash
workshop_env="$HOME/.config/santa-claw-gb10/workshop.env"
(
  set -a
  . "$workshop_env"
  printf 'Santa Claw Village: http://127.0.0.1:%s/santa/\n' "$PORT"
  nemoclaw "$SANTA_SANDBOX" dashboard-url --quiet
)
```

Keep the OpenClaw Dashboard link private because it contains an access token.

For the last 80 lines of setup output, run this while the installer's SSH session in tmux still exists:

```bash
tmux capture-pane -p -t santa-gb10-setup -S -80
```

If the tmux session has closed or the Spark has rebooted, use the commands above to get the links. For recent Village service logs from the current boot, run `journalctl --user -b -u santa-claw-gb10 -n 80 --no-pager`.

On the Spark, open the Santa Claw Village link printed by the installer. Create a Claw, give it a purpose, and run its readiness checks and a real test in **Workshop**. For a first task, ask it to compute **23 × 17** and save the answer in a file. Check that the file contains **391**, then deploy the Claw to your village.

<details>
<summary>I'm using a browser on my laptop</summary>

Open a new **laptop terminal** outside the Spark SSH session and run the printed SSH command there. Replace the final `username@YOUR_SPARK` with your usual Spark SSH destination or SSH alias. Leave the tunnel open and open both printed links in your laptop browser.

</details>

## Live challenge validation

All three challenges passed on a 128 GB Spark running the pinned Qwen 3.6 NVFP4 profile at 32K. The run used isolated challenge records and sample images with the live model and native OpenShell.

- **Post Office** scored 6/6 before and after the reviewed examples and sent all 10 simulated replies through MCP.
- **Grinch containment** confirmed all three OpenShell blocks, rejected Grinch Mail, approved the exact Gift Shop request, and packed five presents.
- **Gift Scanner** passed the vision probe and loaded five gifts. The model labeled four of five sample images correctly. The confirmation step let the tester correct the fifth label before wrapping.

## Remove or reinstall Santa Claw

From the installed checkout on your Spark, preview the cleanup, then run it:

```bash
bash deploy/gb10/cleanup.sh --dry-run
bash deploy/gb10/cleanup.sh
```

Type `DELETE` to confirm. Cleanup removes the Village service, its saved agents and challenge progress, and the Gift Shop container. Export any Claws you want to keep first. The checkout, Qwen servers and weights, and native NemoClaw sandboxes stay on the Spark.

For a reinstall with the existing local sandbox, use `nemoclaw list` to find its name, start it if stopped, then run `bash install.sh --reuse-existing --manage-reboots --sandbox NAME` with that name.

To also remove the Santa-managed Qwen 4, 3.6 and 3.8 servers and their downloaded weights, use `bash deploy/gb10/cleanup.sh --purge-models`. Add `--dry-run` to preview it. A retained sandbox using a removed server will need local inference set up again.

For a full native reset on a dedicated Spark, use [NemoClaw's separate uninstall command](https://docs.nvidia.com/nemoclaw/user-guide/openclaw/manage-sandboxes/operate-sandboxes/uninstall-nemoclaw) before following the fresh-install steps again. Review the sandboxes first because that command can remove other native work.

### Reset for a clean reinstall with the model cached

Use this on a dedicated Spark installed by `bash install.sh`. Reset deletes
the workshop database, agents, checkpoints, and native sandbox data. It removes
the Village service, reboot hook, running model container, and local build and
installer state. It keeps the checkout, pinned Qwen weights, vLLM image, and
host prerequisites such as Docker. Other deployments require a scoped teardown.

```bash
bash install.sh --prefetch-model
bash install.sh
bash deploy/gb10/cleanup.sh --reset-for-reinstall --dry-run
bash deploy/gb10/cleanup.sh --reset-for-reinstall
bash install.sh
```

Type `RESET` when prompted. Wait for the reset to verify the retained model
and image before reinstalling. If it reports a native cleanup failure, inspect
the remaining resources before rerunning the installer.

## After a reboot

OpenClaw and the Village start automatically after a normal Spark reboot. Give Qwen several minutes to load, then reopen the links. Startup also checks and restores the OpenClaw dashboard forward. If you use a laptop, reconnect the SSH tunnel.

<details>
<summary>Setup stopped or the village won't open</summary>

- If you get **Another Santa installer is already running** after an SSH reconnect, run `tmux attach -t santa-gb10-setup` on the Spark to view the existing setup. If setup has exited, rerun the original install command from the repository to resume.
- If vLLM reports low GPU memory or repeatedly restarts, run `nvidia-smi` on the Spark. An existing model server or GPU application can consume the shared memory Qwen needs. Close workloads you own and no longer need, then rerun the installer. The 128 GB profile needs roughly 49 GiB available to CUDA at startup. [NVIDIA vLLM troubleshooting](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/inference/local-inference/set-up-vllm)
- If NVIDIA’s installer reports an unsafe npm directory, inspect the reported path with `namei -l`. If a reported directory is yours and is a real directory, remove group and world write access from that directory with `chmod go-w PATH`. [NVIDIA permission troubleshooting](https://github.com/NVIDIA/NemoClaw/blob/main/docs/reference/troubleshooting.mdx#permission-errors-during-installation)
- If you already run your own vLLM server or need to diagnose Docker, the GPU driver or a service, use the [GB10 operator guide](../../docs/gb10-setup.md).

</details>

## Troubleshooting

### Complete wipe

Use the [complete wipe script](wipe-dedicated-spark.sh) on a dedicated Spark
when you want a fresh checkout and an empty Santa-managed Qwen cache. It
permanently deletes the Village, agents and challenge progress, the dedicated
NemoClaw/OpenShell runtime, model files, and the local checkout. Export any
Claws you want to keep first.

From the Santa Claw checkout on the Spark, run:

```bash
cd "$HOME/santa-claw-brev"
bash deploy/gb10/wipe-dedicated-spark.sh
```

Type the exact `WIPE <hostname>` confirmation shown. The script checks
ownership and stops if it finds a shared gateway or another workshop.
For a reinstall with the Qwen weights already downloaded, use the
[cached reinstall procedure](#reset-for-a-clean-reinstall-with-the-model-cached).

### RESET ALL asks for OpenClaw approval

A fresh OpenClaw installation can run agents with operator write access. Removing
agents during RESET ALL requires administrator access for the sandbox CLI. Setup
checks this and prints a request ID when approval is needed.

1. Open the **OpenClaw dashboard** for this Spark and select **Settings →
   Connections → Devices**.
2. Under **Pending approval**, approve the matching request for the local CLI
   device. This grants the CLI administrator access inside this sandbox.
3. Back in the **Village**, select **Settings → RESET ALL**. If the previous
   attempt already stopped, select **Retry RESET ALL**.

If the setup request has expired, confirm RESET ALL in the Village to request
approval again. The confirmation shows the new request ID before cleanup starts.


### A port is occupied or another OpenClaw deployment is already running

If the standard installer reports an occupied port or detects an existing
NemoClaw installation, you can deploy a second Village alongside your running
NemoClaw, OpenClaw, and vLLM services without reimaging the Spark. The
side-by-side installer reuses the native runtime and local vLLM server. It
creates a dedicated OpenClaw sandbox, a separate Village service and data
directory, and selects an available Village port.

Run these commands on the Spark as the user who runs the existing NemoClaw setup:

```bash
cd "$HOME" &&
git clone https://github.com/Soragi/santa-claw-brev.git santa-claw-winter &&
cd santa-claw-winter &&
bash deploy/gb10/install-side-by-side.sh winter
```

During onboarding, confirm the new sandbox name and the existing local vLLM
endpoint. Use the Village and OpenClaw dashboard links printed for the new
instance. For an interrupted setup, rerun the script from the same checkout
with the same sandbox name.

- **Expected one model on the existing local vLLM server.** Check
  `curl -fsS http://127.0.0.1:8000/v1/models` on the Spark. The script expects
  exactly one served model. If the server uses another port, pass the actual
  port, for example:
  `NEMOCLAW_VLLM_PORT=8010 bash deploy/gb10/install-side-by-side.sh winter`.
- **That sandbox already exists.** Run `nemoclaw list` and choose an unused
  name such as `winter-test`. If this script created the sandbox on a previous
  attempt, resume from the checkout that started it.
- **Port occupied when resuming.** The installer keeps the ports it saved
  earlier. Use `ss -ltnp` on the Spark to identify the listener. If the clash
  is on your laptop's SSH tunnel, pick a different local port in the printed
  `-L` option and use that local port in your browser.
- **The Village is slow to return after reboot.** Give the shared model time
  to load, then check `systemctl --user status santa-claw-gb10-winter` and
  `journalctl --user -b -u santa-claw-gb10-winter -n 40 --no-pager`. Substitute
  your sandbox name for `winter` if you chose a different one.

### NemoClaw works over SSH but the Spark terminal says command not found

An SSH login shell and the desktop terminal can load different Bash startup files.
The desktop terminal may be missing the directory containing `nemoclaw` from its
`PATH`, even while Santa Claw is running.

In the Spark's desktop terminal, start a login shell and check the command:

```bash
bash -l
command -v nemoclaw
```

If it prints a path, run NemoClaw commands in that shell. This makes no persistent
changes. If the command still prints nothing, run the following in both terminals
and compare their paths:

```bash
command -v nemoclaw
printf '%s\n' "$PATH"
```
