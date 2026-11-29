# Santa Claw

A local-first, Christmas-themed agent workshop. Design a printable 3D Claw, give it tools and skills, then deploy it in Santa’s village. Santa coordinates agents running locally in a NemoClaw-managed OpenShell sandbox. Choose local inference or a hosted provider when you deploy.

## Deploy on a clean GB10

### Before you get started (optional preflight for a wiped 128 GB Spark)

Once first-time system setup is complete, run these checks in the Spark terminal if you want to verify Docker and GPU access before installing:

```bash
docker ps
docker run --rm --runtime=nvidia --gpus all ubuntu nvidia-smi
```

If Docker is missing, continue to the quick start. The installer can install Docker, set up Docker group access, and configure the NVIDIA runtime when needed. If you’re preparing the machine manually:

- **Docker socket permission denied.** Run `sudo usermod -aG docker "$(id -un)"`, then sign out and back in. `newgrp docker` can activate membership in a new shell for an immediate check. Docker group membership grants root-level access. [Docker post-install steps](https://docs.docker.com/engine/install/linux-postinstall/)
- **NVIDIA runtime missing.** If `nvidia-smi` works on the host and `nvidia-ctk` is installed, run `sudo nvidia-ctk runtime configure --runtime=docker`, then `sudo systemctl restart docker` when no workloads are running. Repeat the GPU container check. [NVIDIA Container Toolkit verification](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/sample-workload.html)

Follow the [GB10 quick start](deploy/gb10/README.md) to install local Qwen and open Santa Claw Village on a 64 GB or 128 GB Spark. The managed 128 GB install defaults to Qwen 3.6 with a 65,536-token context (64K).

## Launch on NVIDIA Brev (CPU, hosted inference)

[Launch Santa Claw on Brev](https://brev.nvidia.com/launchable/deploy/now?launchableID=env-3MHFwePd3IP0qooURV1nIBbtjp9)

Launch a CPU VM and open **Set up Santa Claw**. Choose Hermes or OpenClaw, keep the recommended NVIDIA Nemotron model or enter a compatible model ID, and enter your NVIDIA Build API key. Click **Start my workshop**. Once ready, open **Enter Santa Claw Village** on your instance page.

Organizers can configure setup, village and native dashboard Secure Links using the [Launchable guide](docs/brev-launchable.md).

### Your first challenge on Brev

1. Open **Santa Claw Village** from the Brev instance page after submitting the setup form. Leave the village page open while installation runs. If it says **Installation stopped**, open **Set up Santa Claw** for the failure details.
2. Enter the village and select the **Post Office**. Create a dedicated mail agent, give it a name, and write its instructions. Tell it which facts in the original letter must match the reply.
3. Choose its MCP permissions and test the boundaries. If a selection is incorrect, adjust it and retry the quiz.
4. Compare ten proposed replies with their source letters. Approve the five accurate replies and reject the five incorrect ones. Check the child's name, requested gift, and any delivery promise.
5. Click **Deploy Agent**. A score of at least **5/6** on the model check qualifies the agent. Watch it handle a letter autonomously, then use bulk send to clear the remaining queue. The Post Office shows a green check when the challenge is complete.

## Workshop

1. **Design:** name and customize a Santa-hat lobster in 3D.
2. **Santa’s Workshop:** write its purpose, select tools and skills, and test native execution and OpenShell network requests. Telegram is optional for the workshop exercises. Before village deployment, complete four independent checks: save the design/configuration, pass OpenShell checks, run the external-access exercise (a confirmed block → owner approval → successful HTTP retry), and complete a real agent test. The external exercise runs a bounded request directly inside OpenShell without a model turn. If its hostname is already allowed, revoke that grant in OpenShell or choose another public hostname to practise the block.
3. **Village:** talk to Santa or individual agents, assign real work and inspect sessions, traces and saved outputs. Santa routes jobs to suitable workers and Snow Inspector reviews results.

Each challenge uses a dedicated new agent. Easy and Technical modes teach the same workflow with different configuration exercises:

- **Post Office:** configure MCP access, review ten incoming replies and deploy an agent to clear the mailbox. [Challenge guide](docs/post-office-challenge.md).
- **Contain the Grinch:** inspect network activity, apply an OpenShell policy and verify that sabotage probes are blocked.
- **Gift scanner:** test the local vision model, scan five objects, confirm labels and recipients, and package them for the sleigh. Camera snapshots use only the selected square. Browser face effects run locally.

After all three challenges, start delivery to celebrate. Santa and the agents remain available for further work. **Open Hackathon** is available immediately. Pick an NVIDIA NemoClaw starter, customize the prompt, and deploy and test your own agent using your existing locally served model. [Open Hackathon guide](docs/open-hackathon.md).

## Export and reset

Export remains available during challenges. Multiple Claws download into separate named folders with configuration, selected knowledge/outputs, GLB and printable STL assets. Exports exclude event credentials, village UI, live approvals and runtime/model weights. Use the included instructions to create a fresh native sandbox or import an authored profile into an existing OpenClaw/Hermes installation; destination policies remain its operator’s responsibility.

**Settings → RESET ALL** returns the village and every challenge to a fresh state with only Santa. It removes workshop agents and progress, preserves the installed model/native connection and saves a private local recovery backup. [Reset details](docs/reset-all.md).

## Operations and development

- [GB10 service maintenance and recovery](docs/gb10-setup.md)
- [Model profile](docs/gb10-models.md) and [manual vLLM setup](docs/vllm-setup.md)
- [OpenShell approvals](docs/openshell-village.md)
- [Health checks, updates and data](docs/operations-and-organizers.md)
- [Security boundaries](SECURITY.md) and [third-party notices](NOTICE.md)

Node.js 22.19+ is required for development:

```bash
npm ci --ignore-scripts
npm test
npm run build
node deploy/check-repository-hygiene.mjs
```

`npm run dev` serves the frontend; `npm start` requires a qualified GB10/native runtime. A frontend build alone does not verify native execution. Fresh-device installation and model capacity must be validated on the target hardware.

Keep local databases, credentials, conversations, generated outputs, screenshots, development notes and audit evidence outside Git. Runtime agent instructions, synthetic exercise data, tests and dependency provenance are maintained source files. This application assumes one trusted private installation; use separate installations for separate trust groups.
