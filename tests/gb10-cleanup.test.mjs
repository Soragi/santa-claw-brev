import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';

const checkout = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const models = ['Qwen3.6-35B-A3B-NVFP4', 'Qwen3.8-27B-NVFP4'];

function fixture(t) {
  const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'santa-cleanup-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const release = path.join(home, 'checkout');
  for (const dir of ['deploy/gb10', 'config', 'node_modules', 'dist']) {
    mkdirSync(path.join(release, dir), { recursive: true });
  }
  for (const file of ['deploy/gb10/cleanup.sh', 'config/installer.json']) {
    copyFileSync(path.join(checkout, file), path.join(release, file));
  }
  const cleanup = path.join(release, 'deploy/gb10/cleanup.sh');
  const bin = path.join(home, 'bin');
  const log = path.join(home, 'calls');
  const state = path.join(home, 'state/santa-claw');
  const data = path.join(home, 'data/santa-claw/data');
  const unit = path.join(home, '.config/systemd/user/santa-claw-gb10.service');
  const envFile = path.join(home, '.config/santa-claw-gb10/workshop.env');
  const receipt = path.join(state, 'installation.json');
  const kept = path.join(home, '.cache/huggingface/hub/models--another--model');
  const cachePaths = [path.join(home, '.cache/huggingface/hub/models--Qwen--Qwen4-35B-A3B-FP8'), ...models.flatMap(model => [
    path.join(home, 'models', model),
    path.join(home, '.cache/huggingface/hub', 'models--nvidia--' + model),
    path.join(home, '.cache/huggingface/hub/.locks', 'models--nvidia--' + model)
  ])];
  function write(file, content = 'fixture') {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  mkdirSync(data, { recursive: true });
  const db = new DatabaseSync(path.join(data, 'workshop.sqlite'));
  db.exec('CREATE TABLE workshop_test (value TEXT)');
  db.close();
  write(unit, 'WorkingDirectory=' + release + '\n');
  write(envFile, 'SANTA_DATA=' + JSON.stringify(data) + '\n');
  write(receipt, JSON.stringify({ schema: 1, root: release, sandbox: 'santa-claw-gb10', nativeOwned: true }));
  for (const dir of [...cachePaths, kept]) write(path.join(dir, 'file'));
  mkdirSync(bin);
  function stub(name, source) {
    writeFileSync(path.join(bin, name), '#!/bin/bash\nset -eu\n' + source + '\n', { mode: 0o700 });
  }
  stub('uname', 'case "$1" in -s) echo Linux;; -m) echo aarch64;; esac');
  stub('id', 'echo 1000');
  stub('flock', 'exit "${LOCK_STATUS:-0}"');
  stub('systemctl', 'printf "systemctl %s\\n" "$*" >> "$TEST_LOG"\n' +
    'if [[ "$1" == cat ]]; then\n' +
    '  [[ "${HAS_HOOK:-0}" == 1 ]] || exit 1\n' +
    '  echo "# Santa Claw managed shutdown hook for uid 1000, sandbox santa-claw-gb10"\n' +
    'fi');
  stub('sudo', 'printf "sudo %s\\n" "$*" >> "$TEST_LOG"');
  stub('docker', `
printf 'docker %s\\n' "$*" >> "$TEST_LOG"
case "$1 \${2:-}" in
 'info '|'image inspect'|'ps -a') ;;
 'container inspect')
  case "$3" in
   santa-claw-giftshop|santa-claw-qwen36|santa-claw-qwen38|santa-claw-qwen4) [[ ! -e "$HOME/\${3}.removed" ]] ;;
   *) exit 1 ;;
  esac ;;
 'inspect --format')
  case "$4" in
   santa-claw-giftshop) echo giftshop ;;
   santa-claw-qwen36) echo "\${MODEL_LABEL:-491c2f1ea524c639598bf8fa787a93fed5a6fbce}" ;;
   santa-claw-qwen4) echo 4d35041fcd017a5608bd83bb65388757919d029c ;;
   santa-claw-qwen38) echo 482ca0f3832238542f8f5295dde86b5f22711d80 ;;
   *) exit 1 ;;
  esac ;;
 'rm -f') touch "$HOME/\${3}.removed" ;;
 'network inspect')
  case "$*" in
   *Labels*) echo openshell ;;
   *Containers*) echo "$OTHER_ENDPOINTS" ;;
  esac ;;
 'network rm') [[ -e "$HOME/santa-claw-giftshop.removed" ]] ;;
 *) exit 2 ;;
esac`);
  const nativePython = spawnSync('which', ['python3'], { encoding: 'utf8' }).stdout.trim();
  stub('python3', `if [[ "$1" == */download-gb10-model.py ]]; then test -f "$HOME/prefetched"; else exec "${nativePython}" "$@"; fi`);
  stub('ss', 'exit 0');
  write(path.join(home, 'prefetched'));
  function nativeFixtures() {
    stub('nemoclaw', `
if [[ "$1" == list ]]; then
 printf '{"sandboxes":[{"name":"%s"}]}\n' "\${NATIVE_SANDBOX:-santa-claw-gb10}"
else
 printf 'nemoclaw %s\n' "$*" >> "$TEST_LOG"
 [[ "\${UNINSTALL_FAIL:-0}" == 0 ]] || exit 1
 rm -- "$HOME/bin/nemoclaw" "$HOME/bin/openshell"
fi`);
    stub('openshell', `printf '{"sandboxes":[{"name":"santa-claw-gb10"}]}\n'`);
  }
  const run = (args, input = 'DELETE\n', extra = {}) => {
    write(log, '');
    const result = spawnSync('bash', [cleanup, ...args], {
      input, encoding: 'utf8', timeout: 5000,
      env: {
        ...process.env, HOME: home, PATH: bin + path.delimiter + process.env.PATH,
        XDG_DATA_HOME: path.join(home, 'data'), XDG_STATE_HOME: path.join(home, 'state'),
        TEST_LOG: log, OTHER_ENDPOINTS: '0', ...extra
      }
    });
    return { ...result, calls: readFileSync(log, 'utf8') };
  };
  return { run, receipt, data, unit, envFile, cachePaths, kept, release, nativeFixtures };
}

test('GB10 cleanup previews and requires explicit confirmation before deleting', t => {
  const f = fixture(t);
  const preview = f.run(['--dry-run', '--purge-models'], '');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /Qwen 4, 3\.6 and 3\.8/);
  assert.equal(preview.calls, '');
  const cancel = f.run([], 'no\n');
  assert.equal(cancel.status, 1);
  assert.equal(cancel.calls, '');
  assert.ok([f.receipt, f.data, f.unit, ...f.cachePaths].every(existsSync));
  const busy = f.run([], 'DELETE\n', { LOCK_STATUS: '1' });
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /installer or cleanup is running/);
  assert.equal(busy.calls, '');
});

test('GB10 cleanup removes the Village and Gift Shop while preserving weights and native resources by default', t => {
  const f = fixture(t);
  const result = f.run([], 'DELETE\n', { HAS_HOOK: '1' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.calls, /systemctl --user disable --now santa-claw-gb10\.service/);
  assert.match(result.calls, /sudo systemctl disable --now santa-claw-gb10-shutdown-1000\.service/);
  assert.match(result.calls, /docker rm -f santa-claw-giftshop/);
  assert.doesNotMatch(result.calls, /docker rm -f santa-claw-qwen|docker network rm/);
  assert.ok([f.receipt, f.data, f.unit, f.envFile].every(p => !existsSync(p)));
  assert.ok([...f.cachePaths, f.kept].every(existsSync));
});

test('GB10 model purge deletes owned current and legacy versions before removing an empty OpenShell network', t => {
  const f = fixture(t);
  const result = f.run(['--purge-models']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.calls, /docker rm -f santa-claw-giftshop\ndocker rm -f santa-claw-qwen36\ndocker rm -f santa-claw-qwen38\ndocker rm -f santa-claw-qwen4\n/);
  assert.match(result.calls, /docker network rm openshell-docker/);
  assert.ok(f.cachePaths.every(p => !existsSync(p)));
  assert.ok(existsSync(f.kept));
  const retry = f.run(['--purge-models'], 'DELETE\n', { OTHER_ENDPOINTS: '1' });
  assert.equal(retry.status, 0, retry.stderr);
  assert.doesNotMatch(retry.calls, /docker rm -f|docker network rm/);
});

test('GB10 cleanup refuses data paths outside the recorded workshop', t => {
  const f = fixture(t);
  writeFileSync(f.envFile, 'SANTA_DATA=' + JSON.stringify(f.kept));
  const result = f.run([]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /workshop data path could not be verified/i);
  assert.equal(result.calls, '');
  assert.ok(existsSync(f.kept));
  assert.ok(existsSync(f.data));
});

test('GB10 cleanup preserves containers and data when model ownership does not match', t => {
  const f = fixture(t);
  const result = f.run(['--purge-models'], 'DELETE\n', { MODEL_LABEL: 'unrelated' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not belong to this installer/);
  assert.doesNotMatch(result.calls, /disable --now|docker rm -f|docker network rm/);
  assert.ok([f.data, f.unit, ...f.cachePaths].every(existsSync));
});

test('reset preserves staged caches and rejects foreign sandboxes before changing files', t => {
  const f = fixture(t);
  f.nativeFixtures();
  const refused = f.run(['--reset-for-reinstall'], 'RESET\n', { NATIVE_SANDBOX: 'winter' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Unexpected sandboxes: winter/);
  assert.ok(existsSync(f.receipt));
  assert.doesNotMatch(refused.calls, /disable --now|docker rm|nemoclaw uninstall/);

  const reset = f.run(['--reset-for-reinstall'], 'RESET\n');
  assert.equal(reset.status, 0, reset.stderr);
  assert.match(reset.calls, /nemoclaw uninstall --yes --destroy-user-data --gateway nemoclaw/);
  assert.ok(f.cachePaths.every(existsSync));
  assert.ok([f.receipt, f.data, f.unit, f.envFile, path.join(f.release, 'dist')].every(p => !existsSync(p)));
});

test('native uninstall failure retains workshop data and the ownership receipt', t => {
  const f = fixture(t);
  f.nativeFixtures();
  const failed = f.run(['--reset-for-reinstall'], 'RESET\n', { UNINSTALL_FAIL: '1' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Native uninstall failed/);
  assert.ok(existsSync(f.data));
  assert.ok(existsSync(f.receipt));
});
