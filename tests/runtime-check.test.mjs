import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { openShellGatewayName } from '../server/openshell.mjs';

test('policy client follows the configured NemoClaw gateway port', () => {
 assert.equal(openShellGatewayName({}), 'nemoclaw');
 assert.equal(openShellGatewayName({ NEMOCLAW_GATEWAY_PORT: '8080' }), 'nemoclaw');
 assert.equal(openShellGatewayName({ NEMOCLAW_GATEWAY_PORT: '8990' }), 'nemoclaw-8990');
 assert.equal(openShellGatewayName({ NEMOCLAW_GATEWAY_PORT: '8990', SANTA_OPENSHELL_GATEWAY: 'workshop' }), 'workshop');
 assert.throws(() => openShellGatewayName({ NEMOCLAW_GATEWAY_PORT: '8990/other' }), /gateway port/);
 assert.throws(() => openShellGatewayName({ SANTA_OPENSHELL_GATEWAY: '../other' }), /gateway name/);
});

test('retry refreshes a missing NemoClaw registration immediately', async () => {
 const dir = await mkdtemp(path.join(os.tmpdir(), 'santa-runtime-'));
 const env = { PATH: process.env.PATH, SANTA_SANDBOX: process.env.SANTA_SANDBOX };
 try {
  const cli = path.join(dir, 'nemoclaw');
  const inventory = path.join(dir, 'inventory.json');
  const pendingId = '12345678-1234-1234-1234-123456789abc';
  await writeFile(cli, [
   '#!/bin/sh',
   'if [ "$1" = list ]; then cat "$(dirname "$0")/inventory.json"; exit; fi',
   'cat >/dev/null',
   "printf '%s\\n' 'SANTA_FAILURE:" + JSON.stringify({
    reason: 'workshop_config', stage: 'patch', cause: 'admin_pairing', requestId: pendingId
   }) + "'",
   'exit 1'
  ].join('\n') + '\n', { mode: 0o700 });
  await writeFile(inventory, JSON.stringify({ sandboxes: [] }));
  process.env.PATH = dir + path.delimiter + env.PATH;
  process.env.SANTA_SANDBOX = 'spark-workshop';
  const { call, connection } = await import('../server/private-runtime.mjs?runtime-check-test');
  const missing = await connection();
  assert.equal(missing.ready, false);
  assert.match(missing.message, /does not list the configured sandbox spark-workshop/);
  await writeFile(inventory, JSON.stringify({ sandboxes: [{ name: 'spark-workshop' }] }));
  assert.equal((await connection()).ready, false);
  assert.equal((await connection({ refresh: true })).ready, true);
  await assert.rejects(call({ op: 'configure', agents: [] }, 10), error=>{
   assert.equal(error.status, 409);
   assert.equal(error.code, 'admin_pairing_required');
   assert.match(error.message, new RegExp(pendingId));
   return true;
  });
 } finally {
  for (const [key, value] of Object.entries(env)) {
   if (value === undefined) delete process.env[key];
   else process.env[key] = value;
  }
  await rm(dir, { recursive: true, force: true });
 }
});

test('in-sandbox checks record a missing OpenClaw binary as a failed check', async () => {
 const source = await readFile(new URL('../deploy/private-runner.cjs', import.meta.url), 'utf8');
 const stdin = new EventEmitter();
 const lines = [];
 const modules = {
  'node:path': path,
  'node:crypto': { randomUUID: () => 'test' },
  'node:fs': {
   mkdirSync() {},
   readFileSync: () => 'probe',
   unlinkSync() {},
   writeFileSync(file) {
    if (file.startsWith('/etc/')) throw Object.assign(Error('Denied'), { code: 'EACCES' });
   }
  },
  'node:child_process': {
   execFileSync(command, args) {
    assert.equal(command, 'openclaw');
    assert.equal(args[0], '--version');
    throw Object.assign(Error('Missing'), { code: 'ENOENT' });
   }
  }
 };
 runInNewContext(source, {
  require: name => modules[name],
  process: { stdin },
  console: { log: line => lines.push(line) }
 });
 stdin.emit('data', JSON.stringify({ op: 'check' }));
 stdin.emit('end');
 assert.equal(lines.length, 1);
 assert.match(lines[0], /^SANTA_RESULT:/);
 const result = JSON.parse(lines[0].slice('SANTA_RESULT:'.length));
 assert.equal(result.passed, false);
 assert.deepEqual(result.checks.map(row => row.status), ['passed', 'passed', 'failed']);
 assert.match(result.checks[2].detail, /OpenClaw is missing inside the selected NemoClaw sandbox/);
});
