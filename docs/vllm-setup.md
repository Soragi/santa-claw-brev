# Run vLLM separately on DGX Spark

Use this guide if you manage the model server yourself. The [Spark quick start](../deploy/gb10/README.md) installs a managed Qwen server for a dedicated workshop. Run the server, NemoClaw, and Santa Claw on the same Spark for the local vLLM option.

## 1. Check the host

Connect to your DGX Spark with your configured SSH alias, or open its local terminal:

```bash
nvidia-smi
uname -m
python3 --version
getconf GNU_LIBC_VERSION
nemoclaw --version
openshell --version
```

This example targets Linux ARM64 on a 128 GB Spark with a driver that supports the CUDA 13 wheels and Blackwell NVFP4 kernels.

## 2. Choose a serving setup

If NemoClaw already manages your local model, verify the recorded sandbox route with `nemoclaw YOUR_SANDBOX status` and use **Current NemoClaw provider** in Santa Claw. Use the [NemoClaw vLLM guide](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/inference/local-inference/set-up-vllm) for supported managed profiles.

Use the steps below to run a separate vLLM server. If one already serves your model, skip to [verify the endpoint](#4-verify-readiness-inference-and-tools).

## 3. Install and start the Qwen NVFP4 example

### Create an isolated runtime

Run these commands on the Spark from the Santa Claw checkout. Install Python’s `venv` support first.

```bash
python3 -m venv .venv-tools
.venv-tools/bin/python -m pip install uv
.venv-tools/bin/uv venv .venv-vllm --python 3.13
.venv-tools/bin/uv pip install --python .venv-vllm/bin/python \
  --torch-backend=auto \
  'vllm==0.28.0' \
  'flashinfer-python==0.6.16.post3' \
  'nvidia-cutlass-dsl==4.6.2'
.venv-tools/bin/uv pip check --python .venv-vllm/bin/python
.venv-tools/bin/uv pip freeze --python .venv-vllm/bin/python \
  > vllm-resolved-requirements.txt
source .venv-vllm/bin/activate
```

If compatible wheels are unavailable, use a supported runtime. [vLLM GPU installation](https://docs.vllm.ai/en/stable/getting_started/installation/gpu/)

Check the Spark-specific kernel prerequisites before downloading weights:

```bash
export CUTE_DSL_ARCH=sm_121a
export MAX_JOBS=8
python - <<'PY'
import torch
from vllm.utils.flashinfer import has_flashinfer_b12x_gemm, has_flashinfer_b12x_moe
capability = torch.cuda.get_device_capability()
print('GPU capability:', capability)
assert capability == (12, 1), 'This example targets DGX Spark / GB10.'
assert has_flashinfer_b12x_gemm() and has_flashinfer_b12x_moe(), 'Required NVFP4 kernels unavailable.'
PY
```

### Launch the server

This profile uses 64K context and one active sequence. Review the [model card and license](https://huggingface.co/nvidia/Qwen3.6-35B-A3B-NVFP4) before downloading the weights and running the pinned model.

```bash
export HF_HOME="$PWD/models/huggingface"

vllm serve nvidia/Qwen3.6-35B-A3B-NVFP4 \
  --revision 1355db6a052410cfd62085d94b58866fd0f2c3c5 \
  --served-model-name santa-qwen \
  --host 127.0.0.1 \
  --port 8000 \
  --tensor-parallel-size 1 \
  --moe-backend flashinfer_b12x \
  --attention-backend flashinfer \
  --kv-cache-dtype fp8 \
  --enable-auto-tool-choice \
  --tool-call-parser qwen3_coder \
  --reasoning-parser qwen3 \
  --default-chat-template-kwargs '{"enable_thinking":false}' \
  --gpu-memory-utilization 0.6 \
  --max-model-len 65536 \
  --max-num-seqs 1 \
  --max-num-batched-tokens 8192 \
  --enable-chunked-prefill \
  --async-scheduling \
  --enable-prefix-caching \
  --load-format fastsafetensors \
  --trust-remote-code
```

Keep the model running while using the workshop. For an event, manage it with its own service. Use the tool parser and chat template supported by your model. [vLLM tool calling](https://docs.vllm.ai/en/stable/features/tool_calling/)

## 4. Verify readiness, inference and tools

In another terminal on the **same GPU host**:

```bash
curl --fail --silent --show-error http://127.0.0.1:8000/health
curl --fail --silent --show-error http://127.0.0.1:8000/v1/models
```

Wait for the model to load. `/v1/models` must include `santa-qwen`, because the example sets that served alias. Do not enter the Hugging Face checkpoint name in Settings when the server exposes a different alias.

Check that the server returns a structured tool call:

```bash
mkdir -p work/vllm-checks
curl --fail --silent --show-error \
  http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  --data '{"model":"santa-qwen","messages":[{"role":"user","content":"Call get_workshop_status once. Do not answer in prose."}],"tools":[{"type":"function","function":{"name":"get_workshop_status","description":"Read workshop readiness","parameters":{"type":"object","properties":{},"additionalProperties":false}}}],"tool_choice":"auto","max_tokens":512,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}' \
  > work/vllm-checks/tool-response.json
python3 - <<'PY'
import json
with open('work/vllm-checks/tool-response.json') as source:
    response = json.load(source)
calls = response['choices'][0]['message'].get('tool_calls', [])
assert any(c['function']['name'] == 'get_workshop_status' for c in calls), 'No structured tool call; check parser/template.'
for call in calls:
    json.loads(call['function']['arguments'])
print('Structured tool call returned; this probe does not execute a tool.')
PY
```

A prose description or code block mentioning a tool is not a structured tool call. Do not proceed with an agent workflow until this check passes.

## 5. Connect NemoClaw and Santa Claw

For a **new** sandbox with an already-running operator model server:

```bash
NEMOCLAW_PROVIDER=vllm \
  nemoclaw onboard --name santa-workshop --agent openclaw
export SANTA_SANDBOX=santa-workshop
npm start
```

For an **existing** Santa Claw installation, keep its sandbox and data. Wait for active jobs to finish, then open **Setup → Model & compute**:

1. Choose **Local · vLLM**.
2. Click **Discover served models**.
3. Select or enter `santa-qwen` for the example above.
4. Click **Apply provider & model** and wait for native verification to complete.
5. In Santa’s Workshop, rerun OpenShell checks and a real test before using the new model for event jobs.

The corresponding operator command for an existing sandbox is:

```bash
export SANTA_SANDBOX=your-existing-local-sandbox
nemoclaw inference set --provider vllm --model santa-qwen \
  --sandbox "$SANTA_SANDBOX"
nemoclaw inference get --json
nemoclaw "$SANTA_SANDBOX" status
```

Do not add `--no-verify`. Model listing confirms discovery; it does not prove the sandbox inference path or actual agent tools work. When switching outside the UI, rerun Workshop checks as well.

In the Workshop, run a test with an agent that has terminal and file tools. Ask it to run `node --version` in OpenShell and save the result to `environment.txt`. Open the file to confirm the tool ran. Run the Gift Scanner test as well if your workshop uses vision.

## 6. Ports, network access and lifecycle

Keep the unauthenticated model server on loopback. If you change its port, set `NEMOCLAW_VLLM_PORT` for NemoClaw and the Village service and update the server command. The service reads its saved environment when it starts.

For a key-protected endpoint, configure credentials through NemoClaw and select **Current NemoClaw provider** in Santa Claw. [NemoClaw endpoint setup](https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/inference/custom-endpoints/set-up-openai-compatible-endpoint)

To stop a foreground model server, press Ctrl-C in its terminal. Reloading Santa Claw leaves an independently managed model server running.

## Troubleshooting

- **No model catalog:** the server is still loading, exited, requires authentication, or listens on another host/port. Inspect its startup log first.
- **Model not found:** use the exact ID in `/v1/models`; this example serves `santa-qwen`.
- **Tool names appear in prose:** check automatic tool choice, the model-specific parser, template and Chat Completions endpoint.
- **Long reasoning / no final answer:** check `enable_thinking:false` for this Qwen profile, then inspect the agent’s separate output budget and timeout.
- **Out of memory:** reduce context/concurrency, inspect competing GPU use and choose a qualified smaller model or a different GPU. Do not assume lowering one setting guarantees the model fits.
- **Missing FlashInfer/NVFP4 kernels:** the pinned build and hardware do not meet this recipe; choose a supported profile instead of changing arbitrary kernel flags.
- **Host curl passes but native verification fails:** inspect `nemoclaw "$SANTA_SANDBOX" status` and `doctor`; repair the native proxy/bridge route. Do not disable verification or expose port 8000 publicly.
- **Port already occupied:** inspect the listener and reuse a verified matching server, or stop only the server you own. Never overwrite an unrelated model service.
