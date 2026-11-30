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

Choose the instructions for the memory listed on your device. Both paths run Qwen locally in vLLM and use OpenClaw. You can install and use them without an NVIDIA Build API key.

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

### 64 GB Spark

First install NVIDIA NemoClaw. Paste this in the same terminal:

```bash
curl -fsSL https://www.nvidia.com/nemoclaw.sh -o "$HOME/nemoclaw-install.sh" &&
  bash "$HOME/nemoclaw-install.sh"
```

Accept the software notice. If asked to choose an agent, select **OpenClaw**. Choose **1** for automatic vLLM setup, then **Yes** for Express Install. Wait for OpenClaw to report that it is ready. [NVIDIA setup reference](https://build.nvidia.com/spark/nemoclaw/instructions#step-1-install-nemoclaw)

Now install Santa Claw and enable automatic reboot recovery for that sandbox:

```bash
bash install.sh --reuse-existing --manage-reboots --sandbox my-assistant
```

If the NVIDIA installer displayed a different sandbox name, use it in the command. Type **y** and wait for **Santa Claw is ready**. If you previously started this same workshop with `./santa-claw up`, run `./santa-claw stop` first. This stops its web app and preserves its data.

## 3. Open the Village and OpenClaw Dashboard

At the end of setup, the installer prints both links and a laptop SSH forwarding command. To see both links again, run this in a new **Spark terminal** as the user who installed Santa Claw:

```bash
printf 'Santa Claw Village: http://127.0.0.1:4310/santa/\n'
nemoclaw santa-claw-gb10 dashboard-url --quiet
```

If you installed with `--sandbox my-assistant` or another name, use that name in the second command. Keep the OpenClaw Dashboard link private because it contains an access token.

For the last 80 lines of setup output, run this while the installer's SSH session in tmux still exists:

```bash
tmux capture-pane -p -t santa-gb10-setup -S -80
```

If the tmux session has closed or the Spark has rebooted, use the commands above to get the links. For recent Village service logs from the current boot, run `journalctl --user -b -u santa-claw-gb10 -n 80 --no-pager`.

On the Spark, open [Santa Claw Village](http://127.0.0.1:4310/santa/). Create a Claw, give it a purpose, and run its readiness checks and a real test in **Workshop**. For a first task, ask it to compute **23 × 17** and save the answer in a file. Check that the file contains **391**, then deploy the Claw to your village.

<details>
<summary>I'm using a browser on my laptop</summary>

Open a new **laptop terminal** outside the Spark SSH session and run the printed SSH command there. Replace the final `username@YOUR_SPARK` with your usual Spark SSH destination or SSH alias. Leave the tunnel open and open both printed links in your laptop browser.

</details>

## Upgrade an existing installer-managed 128 GB Spark to 64K

Finish any active agent jobs first. From the original checkout, pull the update. These commands retain the 32K container for rollback and reuse the pinned weights. Use them only when `santa-claw-qwen36` is the installer-managed Qwen container and your sandbox is named `santa-claw-gb10`.

```bash
git pull --ff-only
docker container inspect --format '{{index .Config.Labels "io.santa-claw.gb10.model-revision"}}' santa-claw-qwen36
```

The inspect command should print `491c2f1ea524c639598bf8fa787a93fed5a6fbce`. Then run:

```bash
docker stop santa-claw-qwen36 &&
docker rename santa-claw-qwen36 santa-claw-qwen36-32k-backup &&
bash deploy/install-gb10-model.sh &&
nemoclaw santa-claw-gb10 inference set --provider vllm-local --model nvidia/Qwen3.6-35B-A3B-NVFP4
```

Check that `curl -fsS http://127.0.0.1:8000/v1/models` reports `"max_model_len":65536` and that `/status` in a new OpenClaw chat shows 64K. Open both dashboards and check Village readiness at `http://127.0.0.1:4310/santa/api/ready`.

If the new server fails, stop and remove the replacement container if it exists, rename `santa-claw-qwen36-32k-backup` back to `santa-claw-qwen36`, start it, and rerun the inference selection command above. Agent and Village data are stored separately from the vLLM container.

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

To also remove the Santa-managed Qwen 3.6 and 3.8 servers and their downloaded weights, use `bash deploy/gb10/cleanup.sh --purge-models`. Add `--dry-run` to preview it. A retained sandbox using a removed server will need local inference set up again.

For a full native reset on a dedicated Spark, use [NemoClaw's separate uninstall command](https://docs.nvidia.com/nemoclaw/user-guide/openclaw/manage-sandboxes/operate-sandboxes/uninstall-nemoclaw) before following the fresh-install steps again. Review the sandboxes first because that command can remove other native work.

## After a reboot

On either path, OpenClaw and the Village start automatically after a normal Spark reboot. Give Qwen several minutes to load, then reopen the links. Startup also checks and restores the OpenClaw dashboard forward. If you use a laptop, reconnect the SSH tunnel.

<details>
<summary>Setup stopped or the village won't open</summary>

- If you get **Another Santa installer is already running** after an SSH reconnect, run `tmux attach -t santa-gb10-setup` on the Spark to view the existing setup. If setup has exited, rerun the original install command from the repository to resume.
- If vLLM reports low GPU memory or repeatedly restarts, run `nvidia-smi` on the Spark. An existing model server or GPU application can consume the shared memory Qwen needs. Close workloads you own and no longer need, then rerun the installer. The 128 GB profile needs roughly 49 GiB available to CUDA at startup. [NVIDIA vLLM troubleshooting](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/inference/local-inference/set-up-vllm)
- If NVIDIA’s installer reports an unsafe npm directory, inspect the reported path with `namei -l`. If a reported directory is yours and is a real directory, remove group and world write access from that directory with `chmod go-w PATH`. [NVIDIA permission troubleshooting](https://github.com/NVIDIA/NemoClaw/blob/main/docs/reference/troubleshooting.mdx#permission-errors-during-installation)
- On the 64 GB path, if NemoClaw is ready and Santa Claw reports a sandbox or model mismatch, use the sandbox name and exact model ID shown by `nemoclaw list` and `nemoclaw YOUR_SANDBOX status`.
- If you already run your own vLLM server or need to diagnose Docker, the GPU driver or a service, use the [GB10 operator guide](../../docs/gb10-setup.md).

</details>

## Troubleshooting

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
