import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractArithmeticAnswers, solveOfflinePhotoQuestion, solveOfflineTextQuestion } from './offlinePhotoSolver.ts';

describe('offline photo arithmetic solver', () => {
  it('solves basic text arithmetic locally without requiring the AI model', () => {
    assert.match(solveOfflineTextQuestion('2 + 2') || '', /2 \+ 2 = 4/);
    assert.match(solveOfflineTextQuestion('What is 125 × 24?') || '', /125 \* 24 = 3000/);
    assert.equal(solveOfflineTextQuestion('Explain photosynthesis'), null);
  });
  it('solves basic arithmetic and respects operator precedence', () => {
    assert.deepEqual(extractArithmeticAnswers('2 + 2\n3 + 4 * 2'), [
      { expression: '2 + 2', answer: 4 },
      { expression: '3 + 4 * 2', answer: 11 },
    ]);
  });

  it('supports parentheses, powers, and division', () => {
    assert.deepEqual(extractArithmeticAnswers('(2 + 3) * 4\n2^3\n12 ÷ 3'), [
      { expression: '(2 + 3) * 4', answer: 20 },
      { expression: '2^3', answer: 8 },
      { expression: '12 / 3', answer: 4 },
    ]);
  });

  it('handles negative values and exponent precedence correctly', () => {
    assert.deepEqual(extractArithmeticAnswers('-2^2\\n(-2)^2\\n2^-2\\n2^3^2'), [
      { expression: '-2^2', answer: -4 },
      { expression: '(-2)^2', answer: 4 },
      { expression: '2^-2', answer: 0.25 },
      { expression: '2^3^2', answer: 512 },
    ]);
  });

  it('rejects oversized or extreme expressions safely', () => {
    assert.equal(solveOfflineTextQuestion('9^999'), null);
    assert.equal(solveOfflineTextQuestion('1'.repeat(250) + ' + 2'), null);
    assert.equal(solveOfflineTextQuestion('1 / 0'), null);
  });

  it('normalizes full-width digits and multiplication signs', () => {
    assert.deepEqual(extractArithmeticAnswers('１２ × ３'), [
      { expression: '12 * 3', answer: 36 },
    ]);
  });

  it('does not invent an answer when there is no arithmetic expression', () => {
    const answer = solveOfflinePhotoQuestion('Explain photosynthesis');
    assert.match(answer, /could not confidently solve/i);
    assert.match(answer, /AI credits/i);
  });

  it('reports a local answer and the extracted text', () => {
    const answer = solveOfflinePhotoQuestion('Calculate 7 + 8');
    assert.match(answer, /7 \+ 8 = 15/);
    assert.match(answer, /no AI credits used/i);
  });
});
