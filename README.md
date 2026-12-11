# Santa Claw

Build an AI agent, give it tools and skills, and deploy it in a 3D workshop. Santa coordinates the agents, NemoClaw manages their runtime, and OpenShell controls what they can access.

## Install

Using a DGX Spark for the workshop? [Download the GB10 developer handout (PDF)](deploy/gb10/santa-claw-gb10-developer-handout.pdf) and keep it open on your Spark.

| Where you want to run Santa Claw | What you need | Setup guide |
| --- | --- | --- |
| DGX Spark (GB10) | 128 GB Spark. Qwen runs on the device. | [Spark quick start](deploy/gb10/README.md) |
| Brev with a GPU | Ubuntu VM with an RTX PRO 6000 Blackwell. Qwen runs on the VM. | [Brev GPU quick start](docs/brev-rtx-install.md) |
| Brev with a CPU | Ubuntu VM and a Build API key. The VM runs the agent, and the hosted model handles inference. | [Brev CPU Launchable](docs/brev-launchable.md) |

Use the [portable launcher](docs/portable-install.md) if you already have a compatible local model server or want to configure hosted inference from the terminal.

## Build your first agent

1. **Design.** Name your Claw and customize its appearance.
2. **Workshop.** Write its purpose and choose its tools and skills. Save the configuration, run OpenShell checks, complete the [external access exercise](docs/openshell-village.md#workshop-gate-exercise), and run a test task. Telegram is optional for the first agent.
3. **Village.** Deploy the Claw, give Santa a task, and inspect the conversation, job trace, and saved files.

Try the [Post Office](docs/post-office-challenge.md) to connect tools through MCP and review replies, **Contain the Grinch** to practice OpenShell policies, and **Gift Scanner** to use a vision model. The [Open Hackathon](docs/open-hackathon.md) lets you build an agent for a task of your own.

## Export or reset

Use **Export** to download agent configurations, a [team diagram](docs/agent-architecture.md), and 3D assets. Each agent has its own folder in a team export. Configure models, credentials, and permissions in the destination runtime.

[RESET ALL](docs/reset-all.md) clears workshop agents and progress so the installed Village is ready for another attendee. For a fresh install from an empty model cache, use the [complete wipe procedure](deploy/gb10/README.md#complete-wipe) on a dedicated Spark.

## Operate or develop

- [Workshop operations](docs/operations-and-organizers.md) for logs, updates, and backups
- [GB10 operator guide](docs/gb10-setup.md) for existing models and sandboxes
- [Model profiles](docs/gb10-models.md) and [manual vLLM setup](docs/vllm-setup.md)
- [Security policy](SECURITY.md) and [third-party notices](NOTICE.md)

Use Node.js 22.19 or later to build and test the application.

```bash
npm ci --ignore-scripts
npm test
npm run build
node deploy/check-repository-hygiene.mjs
```

Use `npm run dev` for frontend work. Use `npm start` with a configured, compatible native runtime to test real agent execution. Keep credentials, workshop data, and generated artifacts outside Git.
