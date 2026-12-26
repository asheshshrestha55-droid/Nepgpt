import assert from 'node:assert/strict';
import { evaluateExpression } from '../lib/plugins/calculator.ts';

assert.equal(evaluateExpression('2 + 2'), 4);
assert.equal(evaluateExpression('2 + 3 * 4'), 14);
assert.equal(evaluateExpression('(2 + 3) * 4'), 20);
assert.equal(evaluateExpression('2^3^2'), 512);
assert.equal(evaluateExpression('7 / 2'), 3.5);
assert.equal(evaluateExpression('1 / 0'), null);
assert.equal(evaluateExpression('2 +'), null);
assert.equal(evaluateExpression('process.exit()'), null);
assert.equal(evaluateExpression('9^999'), null);
assert.equal(evaluateExpression(''), null);

console.log('PASS calculator tool arithmetic, precedence, bounds, and unsafe-input rejection');
