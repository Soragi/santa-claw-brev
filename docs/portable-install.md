# Portable installer

Use this launcher to attach Santa Claw to a hosted model or to a vLLM server already running on the same host. For a managed local model, use the [Spark](../deploy/gb10/README.md) or [Brev GPU](brev-rtx-install.md) installer.

## Prerequisites

Use Linux ARM64 or x86-64, or an Apple Silicon Mac. Install Git and Python 3. On macOS, start Docker Desktop or Colima first. On Linux, setup may require administrator access for Docker and system packages. Keep enough disk space for the native sandbox and browser images.

The selected model must support both tool calls and image input. On a hosted route, the Gift Scanner sends the selected crop to that provider. OpenShell still controls tool network access.

## Start

From a checkout you can keep in place, run one of these commands:

```bash
# Hosted model. Enter the key at the hidden prompt.
./santa-claw up --agent openclaw --provider build --model YOUR_MODEL_ID

# Model already served by vLLM on this host.
./santa-claw up --agent openclaw --provider vllm --model YOUR_SERVED_MODEL_ID --vllm-port 8000
```

Run `./santa-claw models` to list hosted models. If Build rejects a model with HTTP 410, choose an available model with the required capabilities. For unattended setup, provide `NVIDIA_INFERENCE_API_KEY` through your environment’s secret manager.

Use `--agent hermes` if you want Hermes. It uses its own default sandbox and application data directory. Keep passing `--agent hermes` to its management commands. Hermes worker conversations are available in the Village. The native Hermes dashboard shows its own sessions.

The launcher installs the native runtime, builds the Village, and checks sandbox execution, model tool calls, and image inference. Open the Village and agent dashboard links printed at the end. Use `--port 4311` if the default Village port, 4310, is in use.

## Manage and resume

```bash
./santa-claw status
./santa-claw check
./santa-claw logs
./santa-claw stop
./santa-claw up
```

Use `up --plan` with your chosen start options to preview setup. If setup is interrupted, repeat the same command from the same checkout. `stop` stops the Village process and keeps the model, native sandbox, and workshop data. Start the Village again with `up` after reboot.

The default state directory is `~/.local/state/santa-claw-portable` for OpenClaw or `~/.local/state/santa-claw-portable-hermes` for Hermes. If startup fails, check `native-install.log` or `native-onboard.log` in that directory.

## Use an existing native sandbox

Select a dedicated workshop sandbox with a matching provider and model:

```bash
./santa-claw up --reuse-native --sandbox EXISTING_NAME --provider vllm --model EXISTING_MODEL
```

Use a separate sandbox for each workshop or runtime. If you access the camera remotely, use an authenticated HTTPS proxy or a loopback tunnel.

For native prerequisites and setup, see the [NemoClaw quick start](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/get-started/quickstart).
