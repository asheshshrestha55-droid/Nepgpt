import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractArithmeticAnswers } from './offlinePhotoSolver.ts';

const DIGITS = {
  en: '0123456789',
  ne: '०१२३४५६७८९',
  hi: '०१२३४५६७८९',
  ja: '０１２３４５６７８９',
};

const PREFIX = {
  en: 'Calculate:',
  ne: 'गणना गर्नुहोस्:',
  hi: 'हल करें:',
  ja: '計算してください:',
};

function localizeDigits(value, language) {
  return String(value).replace(/\d/g, (digit) => DIGITS[language][Number(digit)]);
}

function makeCase(index, language) {
  const a = (index * 7) % 97 + 1;
  const b = (index * 13) % 89 + 1;
  const operation = index % 6;
  let expression;
  let expected;

  if (operation === 0) {
    expression = `${localizeDigits(a, language)} + ${localizeDigits(b, language)}`;
    expected = a + b;
  } else if (operation === 1) {
    const left = 100 + (index % 90);
    const right = (index % 50) + 1;
    expression = `${localizeDigits(left, language)} − ${localizeDigits(right, language)}`;
    expected = left - right;
  } else if (operation === 2) {
    const left = (index % 20) + 1;
    const right = ((index * 7) % 15) + 1;
    expression = `${localizeDigits(left, language)} × ${localizeDigits(right, language)}`;
    expected = left * right;
  } else if (operation === 3) {
    const quotient = (index % 40) + 1;
    const divisor = (index % 9) + 1;
    expression = `${localizeDigits(quotient * divisor, language)} ÷ ${localizeDigits(divisor, language)}`;
    expected = quotient;
  } else if (operation === 4) {
    const base = (index % 7) + 2;
    const exponent = (index % 3) + 2;
    expression = `${localizeDigits(base, language)}^${localizeDigits(exponent, language)}`;
    expected = base ** exponent;
  } else {
    const percentage = [10, 20, 25, 50, 75][index % 5];
    const base = ((index % 20) + 1) * 20;
    if (language === 'ne') {
      expression = `${localizeDigits(base, language)} को ${localizeDigits(percentage, language)} प्रतिशत`;
    } else if (language === 'hi') {
      expression = `${localizeDigits(base, language)} का ${localizeDigits(percentage, language)} प्रतिशत`;
    } else if (language === 'ja') {
      expression = `${localizeDigits(base, language)}の${localizeDigits(percentage, language)}%`;
    } else {
      expression = `${percentage}% of ${base}`;
    }
    expected = percentage * base / 100;
  }

  const question = language === 'en' && operation === 5
    ? expression
    : `${PREFIX[language]} ${expression}`;
  return { question, expected, language, index };
}

describe('1,000 deterministic multilingual offline arithmetic cases', () => {
  for (const language of ['en', 'ne', 'hi', 'ja']) {
    it(`solves 250 arithmetic and percentage questions in ${language}`, () => {
      for (let index = 0; index < 250; index += 1) {
        const testCase = makeCase(index, language);
        const answers = extractArithmeticAnswers(testCase.question);
        assert.equal(
          answers.length,
          1,
          `Expected one answer for ${language} case ${index}: ${testCase.question}`,
        );
        assert.equal(
          answers[0].answer,
          testCase.expected,
          `Wrong answer for ${language} case ${index}: ${testCase.question}`,
        );
      }
    });
  }
});
