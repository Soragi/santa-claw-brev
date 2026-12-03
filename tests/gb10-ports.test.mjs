import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

test('GB10 port selection skips occupied defaults and preserves explicitly reused native ports', () => {
  const script = String.raw`
import errno
import runpy
import socket
import sys
from unittest.mock import patch

class Listener:
    def bind(self, address):
        if address[1] in (4310, 8000, 8080, 18789):
            raise OSError(errno.EADDRINUSE, "occupied")

    def listen(self):
        pass

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

path = 'deploy/select-gb10-ports.py'
with patch.object(socket, 'socket', lambda *_: Listener()):
    sys.argv = [path, 'fresh']
    runpy.run_path(path, run_name='__main__')
    sys.argv = [path, 'reuse', '8995', '8015']
    runpy.run_path(path, run_name='__main__')
`;
  const result = spawnSync('python3', ['-c', script], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '4311 8010 8990 19000\n4311 8015 8995 18789\n');
});

test('each named Village gets distinct Grinch challenge DNS names', () => {
  const script = "import {inventoryHost,grinchMailHost} from './server/grinch-inventory.mjs'; console.log(inventoryHost,grinchMailHost)";
  for (const [service, suffix] of [['santa-claw-gb10', ''], ['santa-claw-gb10-winter', '-winter']]) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8', env: { ...process.env, SANTA_GB10_SERVICE: service },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), `santas-giftshop${suffix}.north-pole.test grinch-mail${suffix}.north-pole.test`);
  }
});
