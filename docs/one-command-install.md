# Santa Claw installer options

Start with the [DGX Spark quick start](../deploy/gb10/README.md) or the [Brev GPU quick start](brev-rtx-install.md). Run the commands below from the checkout on the machine that runs Santa Claw.

| Command | When to use it |
| --- | --- |
| `bash install.sh` | Install the local model and workshop on a dedicated 128 GB Spark. |
| `bash install.sh --brev` | Install the local model and workshop on an RTX PRO 6000 Brev VM. |
| `bash install.sh --plan` | Preview the Spark installation. Add `--brev` to preview the Brev installation. |
| `bash install.sh --prefetch-model` | Download the pinned model and image before setup. Add `--brev` for the Brev GPU image. |
| `bash install.sh --check --sandbox santa-claw-gb10` | Check an existing Spark installation and its model route. Add `--brev` on Brev. |
| `bash install.sh --reuse-existing --sandbox NAME` | Use a compatible local sandbox you already operate on Spark. Replace `NAME` with its exact name from `nemoclaw list`. |

Use `--yes` to accept the installer’s software and model download prompt in unattended setup. System prerequisites may still require sudo. Rerun the same command from the same checkout to resume a failed install or verify one that is already running. For changes to an installed Village, use [the update procedure](operations-and-organizers.md#updates).

## Model, services, and data

The installer sets up pinned Node.js, NemoClaw, OpenShell, and a local vLLM server with Qwen 3.6 NVFP4 at 64K. It checks sandbox execution, model tool calls, image inference, and application readiness before reporting success. See [the installer pins](../config/installer.json).

The service starts from the original checkout. Workshop data defaults to `~/.local/share/santa-claw/data` and setup state to `~/.local/state/santa-claw`. Both honor their XDG base-directory settings. Keep the checkout and saved data in place when servicing an existing installation. For a workshop, allow time for the first downloads before attendees arrive.

## Remove or reinstall

Use the [complete wipe](../deploy/gb10/README.md#complete-wipe) to start with a fresh checkout and empty Santa-managed model cache, or the [cached reinstall](../deploy/gb10/README.md#reset-for-a-clean-reinstall-with-the-model-cached) to keep the model files.

To remove only the Village and its data from the default Spark deployment, run:

```bash
bash deploy/gb10/cleanup.sh --dry-run
bash deploy/gb10/cleanup.sh
```

Type `DELETE` when prompted. This keeps the checkout, Qwen, and the native sandbox. Add `--purge-models` to remove the Santa-managed model containers and weights too. A retained sandbox will then need a model server before it can run.
