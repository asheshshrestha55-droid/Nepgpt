import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand } from './server.mjs';

test('accepts only explicitly allowlisted Windows applications', () => {
  assert.deepEqual(validateCommand({ action: 'open_app', app: 'notepad' }), { kind: 'app', executable: 'notepad.exe' });
  assert.deepEqual(validateCommand({ action: 'open_app', app: 'calculator' }), { kind: 'app', executable: 'calc.exe' });
  assert.equal(validateCommand({ action: 'open_app', app: 'powershell' }), null);
  assert.equal(validateCommand({ action: 'open_app', app: 'notepad.exe & whoami' }), null);
});

test('accepts only predefined media controls', () => {
  assert.deepEqual(validateCommand({ action: 'media', control: 'play_pause' }), { kind: 'media', key: 0xB3 });
  assert.deepEqual(validateCommand({ action: 'media', control: 'volume_up' }), { kind: 'media', key: 0xAF });
  assert.equal(validateCommand({ action: 'media', control: 'run_command' }), null);
});

test('allows locking the PC but rejects arbitrary commands and malformed bodies', () => {
  assert.deepEqual(validateCommand({ action: 'lock_pc' }), { kind: 'lock' });
  assert.equal(validateCommand({ action: 'shutdown' }), null);
  assert.equal(validateCommand({ action: 'shell', command: 'del *' }), null);
  assert.equal(validateCommand(null), null);
  assert.equal(validateCommand([]), null);
});
