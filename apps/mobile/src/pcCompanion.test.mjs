import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePcAddress, pairWindowsPc, sendWindowsPcCommand } from './pcCompanion.ts';

test('accepts private LAN addresses and normalizes the port', () => {
  assert.equal(normalizePcAddress('192.168.1.20:8765'), 'http://192.168.1.20:8765');
  assert.equal(normalizePcAddress('http://10.0.0.5:8765'), 'http://10.0.0.5:8765');
  assert.throws(() => normalizePcAddress('https://example.com'), /private Wi-Fi address/);
  assert.throws(() => normalizePcAddress('http://8.8.8.8:8765'), /private Wi-Fi address/);
});

test('pairing validates PIN and stores only a returned session token', async () => {
  const result = await pairWindowsPc('192.168.1.20:8765', '123456', async (url, options) => {
    assert.equal(url, 'http://192.168.1.20:8765/pair');
    assert.equal(JSON.parse(String(options?.body)).pin, '123456');
    return new Response(JSON.stringify({ token: 'a'.repeat(64) }), { status: 200 });
  });
  assert.equal(result.address, 'http://192.168.1.20:8765');
  assert.equal(result.token.length, 64);
  await assert.rejects(() => pairWindowsPc('192.168.1.20:8765', '12', fetch), /six-digit/);
});

test('commands use bearer authentication and reject failed requests', async () => {
  await sendWindowsPcCommand('192.168.1.20:8765', 'b'.repeat(64), 'volume-up', undefined, async (url, options) => {
    assert.equal(url, 'http://192.168.1.20:8765/command');
    assert.equal((options?.headers as Record<string, string>).authorization, `Bearer ${'b'.repeat(64)}`);
    return new Response('{}', { status: 200 });
  });
  await assert.rejects(() => sendWindowsPcCommand('192.168.1.20:8765', 'b'.repeat(64), 'volume-up', undefined, async () => new Response(JSON.stringify({ error: 'Pair first' }), { status: 401 })), /Pair first/);
});
