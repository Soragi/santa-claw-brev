# Santa Claw on a Brev CPU Launchable

A CPU Launchable runs the workshop on a Brev VM and uses a hosted model from [Build](https://build.nvidia.com/). You need a Build API key and a model that supports tool calls and images. For local inference on a Brev GPU, use the [RTX PRO 6000 guide](brev-rtx-install.md).

## 1. Create a Launchable

In the [Brev console](https://brev.nvidia.com/), select your organization and open **Launchables → Create Launchable**. [Brev Launchable guide](https://docs.nvidia.com/brev/concepts/launchables)

- Select a **CPU** Ubuntu x86-64 VM. Start with **4 vCPU, 16 GiB RAM, and 100 GiB disk**.
- Under **Software**, select **VM Mode**, turn off Jupyter, and enable **Run a Setup Script**. Paste the complete [GUI setup script](../deploy/brev/gui-setup.sh).
- Under **Source**, select **I don’t have any code files**. The setup script downloads and verifies the workshop release.
- Create the following Brev links with sign-in required. Use **Set up Santa Claw** as the primary link.

| Link name | VM port |
| --- | ---: |
| Set up Santa Claw | 4312 |
| Enter Santa Claw Village | 4311 |
| Agent Dashboard | 4313 |

Use authenticated HTTP links. Keep public TCP ports disabled.

## 2. Run setup

Launch the VM, open **Set up Santa Claw**, and choose **OpenClaw** or **Hermes**. Select the model and enter your Build API key in the masked field. On a new VM, setup downloads and starts the runtime. Wait for setup to report completion before opening **Enter Santa Claw Village**.

If setup shows **Load the workshop files**, use the linked verified archive and upload it through Setup. The form checks the archive before enabling model setup.

## 3. Open the Agent Dashboard

Open **Agent Dashboard** after setup completes. To retrieve the dashboard access code, run this in the **Brev VM terminal**:

```bash
cat ~/.config/santa-claw-launchable/dashboard-code
```

Enter the code on the Brev dashboard page. For OpenClaw, follow the native sign-in prompt. You can retrieve its private token on the VM with `nemoclaw santa-claw-portable gateway-token --quiet`. Keep the code, token, and API key private.

## Optional launch parameters

To collect settings before launch, use [the parameter-based setup script](../deploy/brev/setup.sh) instead of the GUI script. Keep the 4311 and 4313 authenticated links and use the Village link as the primary link. Add these Launch parameters:

| Name | Type and default |
| --- | --- |
| `SANTA_RUNTIME` | Required choice, `hermes` or `openclaw`. Default `hermes`. |
| `SANTA_MODEL` | Required text. Default `nvidia/nemotron-3.5-super-vl-120b-a12b`. |
| `NVIDIA_INFERENCE_API_KEY` | Required secret with no default. Select the organization’s saved secret. |

## If a link does not open

- **Setup or Village is waiting.** Check the VM’s setup progress. In the VM terminal, run `systemctl --user status santa-claw-launchable santa-claw-welcome`.
- **The model setup failed.** Check the Build key and model selected in Setup. For terminal diagnostics, run `cd ~/santa-claw-launchable && ./santa-claw status --agent hermes`. Use `--agent openclaw` if you selected OpenClaw.
- **The Agent Dashboard returns an upstream error after setup.** Run `systemctl --user status santa-claw-dashboard.service` on the VM. For the Village, you can test the app through a local forward from the laptop with `brev port-forward INSTANCE -p 4310:4310`, then open `http://localhost:4310/santa/`.

Before sharing a Launchable with attendees, run the [workshop checks](operations-and-organizers.md#verify-the-workshop-image) on a fresh VM.
