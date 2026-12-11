# GB10 model profiles

| Profile | Model ID served | Configuration |
| --- | --- | --- |
| Managed Spark installer | `nvidia/Qwen3.6-35B-A3B-NVFP4` | [Installer pins](../config/installer.json) |
| Manual Spark vLLM example | `santa-qwen` | [Manual model profile](../config/gb10.json) and [setup](vllm-setup.md) |

Both reference profiles use Qwen 3.6 35B-A3B NVFP4 with a 65,536-token context window and one concurrent sequence. Use the exact ID returned by `/v1/models` when attaching an existing model. Each profile pins its own model revision and serving dependencies.

## Use another local model

Configure it through NemoClaw and verify the recorded sandbox route. On Spark, run `npm run verify:gb10` to check the native connection and structured tool calls. Before using it for the workshop, also run a sandbox command and the Gift Scanner vision test. Text chat alone does not establish tool or image support.

When sizing memory, allow for the complete model weights, context cache, and other running workloads. Increasing context or concurrency can require more memory.

## Context and output limits

The context window holds the conversation, instructions, and tool results. The output limit caps a single response. A tool call truncated at the output limit can fail before a file is saved.

For the known Qwen reference profile with at least 32K context, Santa Claw configures a 12,288-token model response limit. Worker responses are limited to 10,000 tokens or one third of the context, whichever is smaller. Confirm the destination model limits after exporting an agent. [OpenClaw provider rules](https://docs.openclaw.ai/concepts/model-providers/quick-rules)
