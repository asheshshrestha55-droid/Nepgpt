import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractArithmeticAnswers, solveOfflinePhotoQuestion, solveOfflineTextQuestion } from './offlinePhotoSolver.ts';

describe('offline arithmetic solver', () => {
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

  it('supports percentages and percentage word problems in English', () => {
    assert.deepEqual(extractArithmeticAnswers('What is 25% of 80?\n15 percent of 200'), [
      { expression: '25% of 80', answer: 20 },
      { expression: '15% of 200', answer: 30 },
    ]);
    assert.deepEqual(extractArithmeticAnswers('25% * 80'), [
      { expression: '25% * 80', answer: 20 },
    ]);
  });

  it('understands Devanagari digits and Nepali/Hindi percentage phrasing', () => {
    assert.deepEqual(extractArithmeticAnswers('१२ + ३\n८० को २५ प्रतिशत\n80 का 10 प्रतिशत'), [
      { expression: '12 + 3', answer: 15 },
      { expression: '25% of 80', answer: 20 },
      { expression: '10% of 80', answer: 8 },
    ]);
  });

  it('understands Japanese percentage phrasing and full-width digits', () => {
    assert.deepEqual(extractArithmeticAnswers('８０の２５％\n１２ ÷ ３'), [
      { expression: '25% of 80', answer: 20 },
      { expression: '12 / 3', answer: 4 },
    ]);
  });

  it('normalizes Arabic-Indic digits and mathematical symbols', () => {
    assert.deepEqual(extractArithmeticAnswers('١٢ × ٣\n۱۲ ÷ ۴'), [
      { expression: '12 * 3', answer: 36 },
      { expression: '12 / 4', answer: 3 },
    ]);
  });

  it('rejects malformed expressions and division by zero', () => {
    assert.deepEqual(extractArithmeticAnswers('2 + / 3\n5 / 0'), []);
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

describe('offline text arithmetic solver', () => {
  it('solves plain arithmetic without loading the AI model', () => {
    assert.match(solveOfflineTextQuestion('2+2') || '', /2\+2 = 4/);
    assert.match(solveOfflineTextQuestion('What is 3 * 4?') || '', /3 \* 4 = 12/);
    assert.match(solveOfflineTextQuestion('८० को २५ प्रतिशत') || '', /25% of 80 = 20/);
    assert.match(solveOfflineTextQuestion('80の25%') || '', /25% of 80 = 20/);
  });

  it('solves single-variable linear equations with x on either or both sides', () => {
    assert.deepEqual(extractArithmeticAnswers('Solve 2x + 3 = 7\\n3x - 2 = x + 8\\nx / 2 = 4'), [
      { expression: '2x + 3 = 7', answer: 2 },
      { expression: '3x - 2 = x + 8', answer: 5 },
      { expression: 'x / 2 = 4', answer: 8 },
    ]);
    assert.match(solveOfflineTextQuestion('Solve 2x + 3 = 7') || '', /2x \\+ 3 = 7 = 2/);
  });

  it('normalizes full-width and Devanagari digits in linear equations', () => {
    assert.deepEqual(extractArithmeticAnswers('２x + ３ = ７\\n२x + ३ = ७'), [
      { expression: '2x + 3 = 7', answer: 2 },
      { expression: '2x + 3 = 7', answer: 2 },
    ]);
  });

  it('does not guess nonlinear, undefined, or non-unique equations', () => {
    assert.deepEqual(extractArithmeticAnswers('x^2 = 9\\n1/x = 2\\nx = x + 1'), []);
  });

  it('returns null for non-arithmetic questions', () => {
    assert.equal(solveOfflineTextQuestion('Explain photosynthesis'), null);
  });
});
