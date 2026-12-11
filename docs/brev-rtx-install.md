# Install Santa Claw on a Brev GPU VM

Use an **Ubuntu x86-64 VM** with an **RTX PRO 6000 Blackwell (96 GB VRAM)**, at least **32 GiB of system RAM**, and at least **100 GiB of free disk space**. Choose an image with a working GPU driver, Docker GPU support, and passwordless sudo. This setup runs Qwen 3.6 at 64K on the VM and requires no Build API key.

## 1. Connect

Install the [Brev CLI](https://docs.nvidia.com/brev/cli/cli-overview) and sign in with `brev login`. In your **laptop terminal**, run the command below with the instance name shown in the Brev console.

```bash
brev shell YOUR_INSTANCE_NAME
```

In that SSH session, run `nvidia-smi` and check that it lists the RTX PRO 6000.

## 2. Install

Run these commands **inside the VM**.

```bash
git clone https://github.com/Soragi/santa-claw-brev.git
cd santa-claw-brev
bash install.sh --brev
```

Accept the installation prompt and wait for **Santa Claw is ready**. The first run downloads the model and images, then checks that the local runtime supports tool calls and image input.

## 3. Open the dashboards

Copy the SSH forwarding command printed by the installer into a **separate laptop terminal**. Use the SSH destination shown in your instance’s **Connect** panel in place of the printed destination. Keep the terminal open while you use the two printed URLs in your laptop browser.

- **Santa Claw Village** for building and testing agents.
- **OpenClaw Dashboard** for the native agent interface. Keep the URL private because it contains an access token.

## Troubleshooting

- **Systemd session or sudo error.** Connect with `brev shell`. Inside the VM, run `sudo -n true` and `systemctl --user show-environment >/dev/null`. If either fails, ask the instance owner to check the VM image and account permissions.
- **Installation interrupted.** Rerun `bash install.sh --brev` from the same checkout. To preview the installer or download the model first, use [installer options](one-command-install.md).
- **Village unavailable.** From the checkout inside the VM, run the checks below. The installer uses `santa-claw-gb10` as the service name on both Spark and Brev.

```bash
bash install.sh --brev --check
systemctl --user status santa-claw-gb10 --no-pager
journalctl --user -b -u santa-claw-gb10 -n 40 --no-pager
docker ps -a --filter name=santa-claw-qwen36
```

For a CPU VM with hosted inference, use the separate [Brev CPU Launchable guide](brev-launchable.md).
