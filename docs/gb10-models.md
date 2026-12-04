# GB10 model profile

The reference is [Qwen 4 35B-A3B FP8](https://huggingface.co/Qwen/Qwen4-35B-A3B-FP8)
at revision `4d35041fcd017a5608bd83bb65388757919d029c`. The installer, prefetch and manual launcher use the same
[pinned checkpoint and image](../config/installer.json).

- Linux ARM64 DGX Spark / GB10 with 128 GB unified memory.
- 131,072-token context, one concurrent sequence, and FP8 KV cache.
- Qwen 4 tool and reasoning parsers, with the n-gram table offloaded to SSD.
- About 60 GB of model files, plus the vLLM image and installation headroom.

For an existing server, use its exact served ID from `/v1/models`. Verify
memory fit, structured tool calls, image input, and native inference on the
target Spark before the workshop.

## Alternative local models

Ollama and other native local models remain optional. Configure the model with the native toolchain and validate its exact ID, actual memory use, structured tool calls, saved-file workflow and independent review. Local model discovery alone does not qualify an alternative for the agent team.

The reference qualification focuses on vLLM/Qwen. For an already selected native Ollama route, runtime preflight uses its loopback port and exact recorded model rather than requiring Qwen. Its full qualification still requires its own endpoint/model checks; do not report the vLLM profile’s test result as Ollama validation. No local model failure silently switches to NVIDIA Build or another cloud service.

See [vLLM installation](vllm-setup.md), [GB10 setup](gb10-setup.md).

## Code generation and output limits

Context length and per-response output capacity are separate limits. Truncated tool arguments can prevent a file from being saved.

During Workshop configuration, Santa Claw adjusts only the known reference Qwen model/alias to a 12,288-token model output capacity when its declared context is at least 32K. Workers request up to 10,000 tokens, additionally bounded by one third of the declared context; coordinators stay smaller. Unknown models retain their native output capacity. This changes neither the local endpoint nor model weights, server context or concurrency.

Workers are also instructed to write larger implementations in several compact steps. The runtime reports a recognized incomplete/truncated tool call explicitly, preserving any existing saved work. A higher cap does not guarantee that a model will follow instructions or implement every game mechanic correctly. Native model switching may restore its own metadata; the next Santa Claw configuration reconciles the known profile again.

For a take-home deployment, inspect the destination model’s own output capacity and validate it there; the export does not reconfigure an existing OpenClaw provider. OpenClaw documents the distinction between context and output capacity in its [model-provider rules](https://docs.openclaw.ai/concepts/model-providers/quick-rules).
