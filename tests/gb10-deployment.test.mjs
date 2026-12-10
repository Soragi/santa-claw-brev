import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  const oid = createHash('sha256').update('fixture').digest('hex');
  writeFileSync(path.join(snapshot, shard), 'fixture');
  mkdirSync(path.join(dir, 'config'));
  mkdirSync(path.join(dir, 'deploy'));
  copyFileSync(new URL('../config/installer.json', import.meta.url), path.join(dir, 'config/installer.json'));
  for (const script of ['install-gb10-model.sh', 'download-gb10-model.py']) {
    copyFileSync(new URL('../deploy/' + script, import.meta.url), path.join(dir, 'deploy', script));
  }
  writeFileSync(path.join(dir, 'config/gb10-model-files.json'), JSON.stringify({
    repository: model.repository, revision: model.revision, files: { [shard]: { size: 7, oid } }
  }));
  Object.assign(env, { HOME: dir });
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
  *) exit 6 ;;
esac
`);
  stub('ss', 'if [[ "${PORT_OCCUPIED:-0}" = 1 ]]; then echo LISTEN; fi\n');
  stub('curl', `if [[ "$*" = *'/v1/models'* ]]; then
  printf '%s\\n' '${JSON.stringify({ data: [{ id: model.repository, max_model_len: 65536 }] })}'
  exit
fi
printf 'curl %s\\n' "$*" >> "$LOG"
while [[ "$1" != --output ]]; do shift; done
printf '%s' fixture > "$2"
printf '200'
`);
  const script = path.join(dir, 'deploy/install-gb10-model.sh');

  const staged = run(script, '--prefetch');
  assert.equal(staged.status, 0, staged.stderr);
  assert.match(staged.stdout, /Reusing the pinned .* weights/);
  assert.doesNotMatch(staged.calls, /pull|run |network |start /);

  const installed = run(script);
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(installed.calls, /run -d .*--pull=never.*\/usr\/local\/bin\/vllm serve .*--max-model-len 65536/);
  assert.match(installed.calls, /--quantization modelopt .*--attention-backend flashinfer --moe-backend marlin/);
  assert.doesNotMatch(installed.calls, /(^|\n)pull |run --rm/);

  env.SANTA_DEPLOYMENT_PROFILE = 'brev-rtx6000';
  const brev = run(script);
  assert.equal(brev.status, 0, brev.stderr);
  assert.match(brev.calls, /--entrypoint vllm vllm\/vllm-openai@sha256:[a-f0-9]+ serve/);
  assert.match(brev.calls, /--quantization modelopt_fp4 .*--block-size 128 .*--max-model-len 65536/);
  assert.match(brev.calls, /VLLM_HAS_FLASHINFER_CUBIN=1/);
  const brevPrefetch = run(script, '--prefetch');
  assert.equal(brevPrefetch.status, 0, brevPrefetch.stderr);
  assert.match(brevPrefetch.calls, /image inspect vllm\/vllm-openai@sha256:/);
  assert.doesNotMatch(brevPrefetch.calls, /run -d/);
  delete env.SANTA_DEPLOYMENT_PROFILE;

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

  writeFileSync(path.join(snapshot, shard), 'short');
  const blobs = path.join(modelCache, 'blobs');
  mkdirSync(blobs);
  const incomplete = path.join(blobs, oid + '.incomplete');
  writeFileSync(incomplete, 'legacy partial');
  const repaired = run(script, '--prefetch');
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.match(repaired.calls, /curl .*--continue-at - .*huggingface\.co/);
  assert.doesNotMatch(repaired.calls, /run -d|run --rm/);
  assert.equal(readFileSync(path.join(snapshot, shard), 'utf8'), 'fixture');
  assert.equal(existsSync(incomplete), false);
  const archive = readdirSync(modelCache).find(name => name.startsWith('.xet-partials.'));
  assert.equal(readFileSync(path.join(modelCache, archive, oid + '.incomplete'), 'utf8'), 'legacy partial');
});

test('Qwen download resumes saved bytes through an outage and rejects an invalid complete file', () => {
  const python = `
import hashlib, runpy, tempfile
from pathlib import Path

download = runpy.run_path('deploy/download-gb10-model.py')['download_file']
body = b'pinned model bytes'
entry = {'size': len(body), 'oid': hashlib.sha256(body).hexdigest()}

with tempfile.TemporaryDirectory() as work:
    partial = Path(work) / 'shard.incomplete'
    final = Path(work) / 'shard'
    partial.write_bytes(body[:5])
    attempts, waits = [], []

    def recover(url, output, name, size):
        offset = output.stat().st_size
        attempts.append(offset)
        if len(attempts) == 1:
            return 6, '000'  # DNS interruption
        if len(attempts) == 2:
            with output.open('ab') as stream:
                stream.write(body[offset:9])
            return 18, '206'  # connection dropped after additional bytes
        with output.open('ab') as stream:
            stream.write(body[offset:])
        return 0, '206'

    download('https://example.test', partial, final, 'shard', entry, transfer=recover, pause=waits.append)
    assert attempts == [5, 5, 9], attempts
    assert waits == [5, 5], waits
    assert final.read_bytes() == body and not partial.exists()

    final.unlink()
    partial.write_bytes(b'!' * len(body))
    try:
        download('https://example.test', partial, final, 'shard', entry, transfer=recover, pause=waits.append)
    except ValueError as error:
        assert 'Checksum mismatch' in str(error)
    else:
        raise AssertionError('corrupt data accepted')
    assert not final.exists() and not partial.exists()

    partial.write_bytes(body[:5])
    waits.clear()
    try:
        download('https://example.test', partial, final, 'shard', entry,
                 transfer=lambda *_: (6, '000'), pause=waits.append)
    except ValueError as error:
        assert 'stopped at 5' in str(error)
    else:
        raise AssertionError('permanent outage did not fail')
    assert len(waits) == 7 and partial.read_bytes() == body[:5]
`;
  const result = spawnSync('python3', ['-c', python], { encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 0, result.stderr);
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
