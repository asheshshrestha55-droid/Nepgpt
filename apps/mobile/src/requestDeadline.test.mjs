import test from 'node:test';
import assert from 'node:assert/strict';
import { withDeadline } from '../src/requestDeadline.ts';

test('withDeadline returns a completed operation result', async () => {
  assert.equal(await withDeadline(Promise.resolve('ok'), 100, 'timed out'), 'ok');
});

test('withDeadline rejects when an operation never settles', async () => {
  await assert.rejects(
    withDeadline(new Promise(() => {}), 15, 'health check deadline reached'),
    /health check deadline reached/,
  );
});

test('withDeadline preserves an operation error', async () => {
  await assert.rejects(
    withDeadline(Promise.reject(new Error('network failed')), 100, 'timed out'),
    /network failed/,
  );
});
