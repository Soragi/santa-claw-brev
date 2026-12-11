# GB10 operator guide

For a new Spark, follow the [Spark quick start](../deploy/gb10/README.md). Use this guide if you already run a local model or sandbox, or need to troubleshoot the installed service.

## Existing models and sandboxes

For a second workshop on the same host, use the [side-by-side installer](../deploy/gb10/README.md#a-port-is-occupied-or-another-openclaw-deployment-is-already-running). It reuses your compatible runtime and model with a separate workshop sandbox. Use the same checkout and sandbox name to resume it.

To attach Santa Claw to an existing, dedicated workshop sandbox, run `nemoclaw list` to find its name. Start the sandbox if it is stopped, then run this from the checkout with the actual name:

```bash
bash install.sh --reuse-existing --manage-reboots --sandbox YOUR_SANDBOX
```

The existing native stack must support structured sandbox inventory, execution, and inference switching. Use NemoClaw 0.0.137+ and OpenShell 0.0.116+ as the reference. The sandbox must already have a compatible local model route. To qualify an operator-managed server, use the exact model ID it returns:

```bash
curl -fsS http://127.0.0.1:8000/v1/models
export SANTA_LOCAL_MODEL=YOUR_SERVED_MODEL_ID
export SANTA_SANDBOX=YOUR_SANDBOX
npm run verify:gb10
```

The managed installer serves the repository model ID. The [manual vLLM example](vllm-setup.md) serves the alias `santa-qwen`. Keep the model endpoint private and manage its startup if the model server is yours.

## Repair host or gateway prerequisites

- **Docker socket permission denied.** Run `sudo usermod -aG docker "$(id -un)"`, then sign out and back in. Docker group membership grants root-equivalent access. [Docker group setup](https://docs.docker.com/engine/install/linux-postinstall/)
- **Container GPU access fails.** First check `nvidia-smi` on the Spark. The installer can configure Docker’s NVIDIA runtime on a fresh machine. If managing it yourself, run `sudo nvidia-ctk runtime configure --runtime=docker` and restart Docker during a maintenance window. [Container Toolkit verification](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/sample-workload.html)
- **Unsafe npm directory.** Run `namei -l PATH` using the path in the error. For a real directory you own, remove group and world write access with `chmod go-w PATH`. [NemoClaw permission troubleshooting](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/reference/troubleshooting)
- **An old CLI is found first.** Run `command -v nemoclaw` and `nemoclaw --version`. If you installed a user-local version, put it first with `export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"`.

For a gateway upgraded from an older release, `openshell settings get -g nemoclaw --global` shows whether `providers_v2_enabled` is set. The pinned native profile uses it. Review existing providers and back up gateway state before enabling it with `openshell settings set -g nemoclaw --global --key providers_v2_enabled --value true --yes`. Substitute the correct gateway name. This affects all sandboxes on that gateway.

## Service and data

| Item | Default installer path |
| --- | --- |
| User service | `santa-claw-gb10.service` |
| Service settings | `~/.config/santa-claw-gb10/workshop.env` |
| Workshop data | `~/.local/share/santa-claw/data` |

A manual `npm start` uses the checkout’s `data/` directory unless you set `SANTA_DATA`. Keep the installed data path when [updating the service](operations-and-organizers.md#updates).

Local deployment keeps model inference on the Spark. Initial setup still downloads software and model files. Web tools and Telegram need their own approved external access.
