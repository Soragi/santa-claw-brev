import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const installer = JSON.parse(readFileSync(new URL('../config/installer.json', import.meta.url)));
const model = installer.managedModel;

function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'santa-gb10-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  const log = path.join(dir, 'calls');
  writeFileSync(log, '');
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, LOG: log };
  const stub = (name, commands) => writeFileSync(path.join(bin, name), '#!/bin/bash\nset -eu\n' + commands, { mode: 0o700 });
  const run = (script, ...args) => {
    writeFileSync(log, '');
    const result = spawnSync('bash', [script, ...args], { env, encoding: 'utf8', timeout: 5000 });
    return { ...result, calls: readFileSync(log, 'utf8') };
  };
  return { dir, env, stub, run };
}

test('prefetch and managed vLLM startup reuse a complete pinned cache without download', t => {
  const { dir, env, stub, run } = fixture(t);
  const modelCache = path.join(dir, '.cache/huggingface/hub', 'models--' + model.repository.replace('/', '--'));
  const snapshot = path.join(modelCache, 'snapshots', model.revision);
  mkdirSync(snapshot, { recursive: true });
  const shard = 'model-00001-of-00001.safetensors';
  for (const name of ['chat_template.jinja', 'config.json', 'generation_config.json', 'hf_quant_config.json',
    'preprocessor_config.json', 'tokenizer.json',
    'tokenizer_config.json', 'video_preprocessor_config.json', 'vocab.json', shard]) {
    writeFileSync(path.join(snapshot, name), 'fixture');
  }
  writeFileSync(path.join(snapshot, 'model.safetensors.index.json'), JSON.stringify({ weight_map: { weight: shard } }));
  Object.assign(env, { HOME: dir, MISSING_SHARD: path.join(snapshot, shard) });
  stub('docker', `printf '%s\\n' "$*" >> "$LOG"
case "$1 $2" in
  'image inspect') exit 0 ;;
  'container inspect') [[ -n "\${MODEL_CONTAINER_MODE:-}" ]] || exit 1; echo 'owned-container' ;;
  'inspect --format') case "$3" in
    *Config.Labels*) [[ "$MODEL_CONTAINER_MODE" != unowned ]] || { echo 'different-image'; exit 0; }
      printf '%s\\n' "${model.revision} ${model.image}" ;;
    *Config.Cmd*) case "$MODEL_CONTAINER_MODE" in
      legacy) echo '/root/.cache/huggingface/hub/models--${model.repository.replace('/', '--')}/snapshots/${model.revision}' ;;
      working) echo '/usr/local/bin/vllm' ;;
      *) echo 'custom-command' ;;
    esac ;;
    *) exit 6 ;;
  esac ;;
  'rm -f'|'start owned-container') [[ "$MODEL_CONTAINER_MODE" != unowned ]] ;;
  'network inspect') [[ "$*" != *IPAM* ]] || echo 172.17.0.1
    [[ "$*" != *Driver* ]] || echo bridge ;;
  'run -d') exit 0 ;;
  'run --rm') [[ "$*" = *HF_HUB_DISABLE_XET=1* ]] || exit 7
    if [ "\${DOWNLOAD_FAIL:-0}" = retry ] && [ "$(grep -c '^run --rm' "$LOG")" -eq 1 ]; then exit 1; fi
    if [ "\${DOWNLOAD_FAIL:-0}" = always ]; then exit 1; fi
    if [ "\${DOWNLOAD_FAIL:-0}" = interrupt ]; then exit 130; fi
    printf '%s' fixture > "$MISSING_SHARD" ;;
  *) exit 6 ;;
esac
`);
  stub('ss', 'if [[ "${PORT_OCCUPIED:-0}" = 1 ]]; then echo LISTEN; fi\n');
  stub('sleep', 'printf "wait %s\\n" "$1" >> "$LOG"\n');
  stub('curl', `printf '%s\\n' '${JSON.stringify({ data: [{ id: model.repository, max_model_len: 32768 }] })}'\n`);
  const script = 'deploy/install-gb10-model.sh';

  const staged = run(script, '--prefetch');
  assert.equal(staged.status, 0, staged.stderr);
  assert.match(staged.stdout, /Reusing the pinned .* weights/);
  assert.doesNotMatch(staged.calls, /pull|run |network |start /);

  const installed = run(script);
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(installed.calls, /run -d .*--pull=never.*\/usr\/local\/bin\/vllm serve .*--max-model-len 32768/);
  assert.match(installed.calls, /--quantization modelopt .*--attention-backend flashinfer --moe-backend marlin/);
  assert.doesNotMatch(installed.calls, /(^|\n)pull |run --rm/);

  env.MODEL_CONTAINER_MODE = 'legacy';
  const replacement = run(script);
  assert.equal(replacement.status, 0, replacement.stderr);
  assert.match(replacement.calls, /rm -f owned-container\n[\s\S]*run -d .*\/usr\/local\/bin\/vllm serve/);
  assert.doesNotMatch(replacement.calls, /(^|\n)pull |run --rm/);

  env.MODEL_CONTAINER_MODE = 'working';
  const existing = run(script);
  assert.equal(existing.status, 0, existing.stderr);
  assert.match(existing.calls, /start owned-container/);
  assert.doesNotMatch(existing.calls, /rm -f|run -d/);

  for (const mode of ['unowned', 'custom']) {
    env.MODEL_CONTAINER_MODE = mode;
    const unrelated = run(script);
    assert.equal(unrelated.status, 1);
    assert.match(unrelated.stderr, /configuration was preserved/);
    assert.doesNotMatch(unrelated.calls, /rm -f|run -d|start /);
  }
  delete env.MODEL_CONTAINER_MODE;

  env.PORT_OCCUPIED = '1';
  const existingServer = run(script);
  assert.equal(existingServer.status, 1);
  assert.match(existingServer.stderr, /port 8000 is already in use/);
  assert.doesNotMatch(existingServer.calls, /run |pull|start |stop /);
  delete env.PORT_OCCUPIED;

  rmSync(env.MISSING_SHARD);
  const blobs = path.join(modelCache, 'blobs');
  mkdirSync(blobs);
  const incomplete = path.join(blobs, 'shard.incomplete');
  writeFileSync(incomplete, 'legacy partial');
  env.DOWNLOAD_FAIL = 'retry';
  const repaired = run(script, '--prefetch');
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.equal((repaired.calls.match(/^run --rm /gm) || []).length, 2);
  assert.match(repaired.calls, /HF_HUB_DISABLE_XET=1/);
  assert.match(repaired.calls, /snapshot_download/);
  assert.doesNotMatch(repaired.calls, /run -d/);
  assert.equal(existsSync(incomplete), false);
  const archive = readdirSync(modelCache).find(name => name.startsWith('.xet-partials.'));
  assert.equal(readFileSync(path.join(modelCache, archive, 'shard.incomplete'), 'utf8'), 'legacy partial');

  rmSync(env.MISSING_SHARD);
  writeFileSync(incomplete, 'HTTP partial');
  env.DOWNLOAD_FAIL = 'always';
  const exhausted = run(script, '--prefetch');
  assert.equal(exhausted.status, 1);
  assert.match(exhausted.stderr, /Qwen download did not complete/);
  assert.equal((exhausted.calls.match(/^run --rm /gm) || []).length, 3);
  assert.equal(readFileSync(incomplete, 'utf8'), 'HTTP partial');

  env.DOWNLOAD_FAIL = 'interrupt';
  const interrupted = run(script, '--prefetch');
  assert.equal(interrupted.status, 130);
  assert.equal((interrupted.calls.match(/^run --rm /gm) || []).length, 1);
});

test('GB10 startup recovers a missing dashboard forward even without the shutdown marker', t => {
  const { dir, env, stub, run } = fixture(t);
  const deploy = path.join(dir, 'deploy');
  mkdirSync(deploy);
  mkdirSync(path.join(dir, 'dist'));
  mkdirSync(path.join(dir, 'node_modules'));
  writeFileSync(path.join(dir, 'dist/index.html'), '');
  const startup = path.join(deploy, 'start-workshop.sh');
  for (const name of ['start-workshop.sh', 'gb10-sandbox-boot.sh']) {
    copyFileSync(new URL('../deploy/' + name, import.meta.url), path.join(deploy, name));
  }
  Object.assign(env, { SANTA_SANDBOX: 'santa-test', SANTA_DATA: path.join(dir, 'data'), SANTA_GB10_BOOT_STATE: dir });
  stub('node', 'printf "node %s\\n" "${1##*/}" >> "$LOG"\nif [[ "$1" = */check-gb10.mjs ]]; then exit "${RUNTIME_EXIT:-0}"; fi\n');
  stub('timeout', '[[ "$1 $2" = "--kill-after=5s 30s" ]]\nshift 2\nexec "$@"\n');
  stub('nemoclaw', 'printf "nemoclaw %s\\n" "$*" >> "$LOG"\nexit "${RECOVERY_EXIT:-0}"\n');
  const managed = run(startup);
  assert.equal(managed.status, 0, managed.stderr);
  assert.equal(managed.calls, 'node check-gb10.mjs\nnemoclaw santa-test recover\nnode private-index.mjs\n');

  env.RECOVERY_EXIT = '1';
  const occupied = run(startup);
  assert.equal(occupied.status, 0, occupied.stderr);
  assert.match(occupied.stderr, /dashboard forward could not be confirmed/);
  assert.equal(occupied.calls, managed.calls);

  env.RECOVERY_EXIT = '124';
  const timedOut = run(startup);
  assert.equal(timedOut.status, 0, timedOut.stderr);
  assert.equal(timedOut.calls, managed.calls);

  env.RUNTIME_EXIT = '7';
  const failed = run(startup);
  assert.equal(failed.status, 7);
  assert.doesNotMatch(failed.calls, /recover|private-index/);

  delete env.RUNTIME_EXIT;
  delete env.SANTA_GB10_BOOT_STATE;
  const unmanaged = run(startup);
  assert.equal(unmanaged.status, 0, unmanaged.stderr);
  assert.doesNotMatch(unmanaged.calls, /recover/);
});

test('interactive Spark SSH setup uses a reattachable tmux session and preserves install arguments', t => {
  const { dir, env, stub, run } = fixture(t);
  stub('tmux', 'printf "%s\\n" "$@" >> "$LOG"\n');
  Object.assign(env, { SSH_TTY: '/dev/pts/test', SANTA_TEST_CHECKOUT: path.join(dir, 'checkout with spaces') });
  delete env.TMUX;
  const command = 'source deploy/gb10-install-session.sh; SANTA_CHECKOUT=$SANTA_TEST_CHECKOUT; enter_gb10_install_session --sandbox santa-test --yes';
  const runWithTerminal = extra => spawnSync('python3', ['-c', `
import os, pty, subprocess, sys
master, terminal = pty.openpty()
try:
    status = subprocess.run(["bash", "-c", sys.argv[1]], stdin=terminal,
                            stdout=terminal, stderr=terminal, timeout=5).returncode
finally:
    os.close(terminal)
    os.close(master)
sys.exit(status)
`, command], { env: { ...env, ...extra }, encoding: 'utf8', timeout: 6000 });
  const log = env.LOG;

  assert.equal(run('-c', command).calls, '', 'SSH without a terminal must stay non-interactive');
  const ssh = runWithTerminal({});
  assert.equal(ssh.status, 0, ssh.stderr);
  const argv = readFileSync(log, 'utf8').trimEnd().split('\n');
  assert.deepEqual(argv.slice(0, 6), ['new-session', '-A', '-s', 'santa-gb10-setup', '-c', env.SANTA_TEST_CHECKOUT]);
  assert.deepEqual(argv.slice(-5), ['bash', path.join(env.SANTA_TEST_CHECKOUT, 'install.sh'), '--sandbox', 'santa-test', '--yes']);
  assert.match(argv.join('\n'), /exec bash -i/);

  writeFileSync(log, '');
  assert.equal(runWithTerminal({ TMUX: 'existing-session' }).status, 0);
  assert.equal(readFileSync(log, 'utf8'), '', 'install inside tmux must not create another session');

  assert.equal(runWithTerminal({ SSH_TTY: '' }).status, 0);
  assert.equal(readFileSync(log, 'utf8'), '', 'a local Spark terminal must run the installer directly');
});
