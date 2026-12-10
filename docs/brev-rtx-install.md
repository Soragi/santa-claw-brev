# Santa Claw on Brev with RTX PRO 6000

Create an Ubuntu x86-64 Brev VM with one RTX PRO 6000 Blackwell GPU (96 GB
VRAM), at least 32 GiB of system RAM, and at least 100 GiB free disk space.
Choose an image with a working NVIDIA driver and NVIDIA Container Toolkit.
Run `nvidia-smi` in the VM terminal to confirm the GPU is visible. The
installation runs local inference and needs no NVIDIA Build API key.

## Connect and install

On your laptop, connect using the Brev CLI:

```bash
brev shell YOUR_INSTANCE_NAME
```

In that SSH session, run:

```bash
git clone https://github.com/Soragi/santa-claw-brev.git
cd santa-claw-brev
bash install.sh --brev
```

Wait for **Santa Claw is ready**. The installer uses a pinned AMD64 vLLM
image and Qwen 3.6 NVFP4 at 64K with one active sequence. It validates
structured tool calls and image inference through the local runtime before
reporting success. The serving flags are based on the
[RTX PRO 6000 vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.6-35B-A3B?hardware=rtx_pro_6000&variant=nvfp4).

The standard Ubuntu VM provides passwordless sudo for required system
commands. The installer uses it directly, so you only need to answer the
installation consent prompt. If you see a systemd user-session or sudo
error in a notebook terminal, reconnect via `brev shell` and retry.
Check the SSH session with `sudo -n true` and
`systemctl --user show-environment >/dev/null`. If either still fails, ask
the instance owner to check the VM image and account permissions.

For a preview, run `bash install.sh --brev --plan`. To stage only the pinned
image and weights, run `bash install.sh --brev --prefetch-model`. To resume,
use the same checkout and rerun `bash install.sh --brev`.

## Open the dashboards

Use the SSH forwarding command printed by the installer in a terminal on
your laptop. Replace `YOUR_BREV_VM` in the printed command with the Brev VM's
SSH destination from its **Connect** panel. Alternatively, use the same local
and remote ports with Brev CLI port forwarding. Open the two printed URLs
in your laptop browser and keep the OpenClaw URL private. Village, OpenClaw,
and vLLM use private listeners.

The default Village port is 4310. To troubleshoot startup on the VM:

```bash
bash install.sh --brev --check
systemctl --user status santa-claw-gb10 --no-pager
journalctl --user -b -u santa-claw-gb10 -n 40 --no-pager
docker ps -a --filter name=santa-claw-qwen36
```

The service name is shared with the Spark installer for compatibility with
existing service tooling. The legacy CPU Launchable has its own
[setup guide](brev-launchable.md).
