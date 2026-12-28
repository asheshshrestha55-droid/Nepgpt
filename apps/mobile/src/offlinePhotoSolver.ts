function tokenize(expression: string): string[] | null {
  const compact = expression.replace(/\s+/g, '');
  const tokens = compact.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/^%])/g);
  if (!tokens || tokens.join('') !== compact) return null;
  return tokens;
}

function evaluateArithmetic(expression: string): number | null {
  const tokens = tokenize(expression);
  if (!tokens) return null;
  let index = 0;

  function primary(): number {
    const token = tokens[index++];
    if (token === '+') return primary();
    if (token === '-') return -primary();
    let value: number;
    if (token === '(') {
      value = addSub();
      if (tokens[index++] !== ')') throw new Error('Missing closing parenthesis');
    } else {
      if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error('Expected a number');
      value = Number(token);
    }
    // A postfix percent converts a value to its percentage equivalent:
    // 25% = 0.25, so 25% * 80 = 20.
    while (tokens[index] === '%') {
      index++;
      value /= 100;
    }
    return value;
  }

  function power(): number {
    const value = primary();
    if (tokens[index] === '^') {
      index++;
      return Math.pow(value, power());
    }
    return value;
  }

  function multiplyDivide(): number {
    let value = power();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const operator = tokens[index++];
      const right = power();
      if (operator === '/' && right === 0) throw new Error('Division by zero');
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  }

  function addSub(): number {
    let value = multiplyDivide();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const operator = tokens[index++];
      const right = multiplyDivide();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  }

  try {
    const result = addSub();
    if (index !== tokens.length || !Number.isFinite(result)) return null;
    return Math.abs(result) < 1e-10 ? 0 : Number(result.toFixed(8));
  } catch {
    return null;
  }
}

function normalizeMathText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u0966-\u096f]/g, (character) => String(character.charCodeAt(0) - 0x0966))
    .replace(/[\u0660-\u0669]/g, (character) => String(character.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (character) => String(character.charCodeAt(0) - 0x06f0))
    .replace(/×/g, '*')
    .replace(/[÷／]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[＝]/g, '=');
}

function extractPercentageAnswers(normalized: string): Array<{ expression: string; answer: number; position: number }> {
  const answers: Array<{ expression: string; answer: number; position: number }> = [];
  const seen = new Set<string>();
  // Use horizontal whitespace only so a percentage cannot accidentally bind
  // to the first number on the next line.
  const percentageFirst = /(?<![\d.])(\d+(?:\.\d+)?|\.\d+)[ \t]*(?:%|percent(?:age)?|per[ \t]*cent|प्रतिशत|パーセント)[ \t]*(?:(?:of|को|का|की|の)[ \t]*)?(\d+(?:\.\d+)?|\.\d+)(?![\d.])/giu;
  for (const match of normalized.matchAll(percentageFirst)) {
    const percentage = Number(match[1]);
    const base = Number(match[2]);
    if (!Number.isFinite(percentage) || !Number.isFinite(base)) continue;
    const expression = `${percentage}% of ${base}`;
    if (seen.has(expression)) continue;
    seen.add(expression);
    answers.push({ expression, answer: Number((percentage * base / 100).toFixed(8)), position: match.index ?? 0 });
  }

  const baseFirst = /(?<![\d.])(\d+(?:\.\d+)?|\.\d+)[ \t]*(?:को|का|की|の)[ \t]*(\d+(?:\.\d+)?|\.\d+)[ \t]*(?:%|percent(?:age)?|per[ \t]*cent|प्रतिशत|パーセント)(?![\d.])/giu;
  for (const match of normalized.matchAll(baseFirst)) {
    const base = Number(match[1]);
    const percentage = Number(match[2]);
    if (!Number.isFinite(percentage) || !Number.isFinite(base)) continue;
    const expression = `${percentage}% of ${base}`;
    if (seen.has(expression)) continue;
    seen.add(expression);
    answers.push({ expression, answer: Number((percentage * base / 100).toFixed(8)), position: match.index ?? 0 });
  }
  return answers;
}
function extractLinearEquationAnswers(text: string): Array<{ expression: string; answer: number; position: number }> {
  const answers: Array<{ expression: string; answer: number; position: number }> = [];
  const equationPattern = /(?:^|[^A-Za-z])([0-9xX().+\-*/^ \t]+=[0-9xX().+\-*/^ \t]+)(?=$|[^A-Za-z])/g;

  function evaluateAt(expression: string, value: number): number | null {
    // Accept conventional implicit multiplication such as 2x and x(3 + 1).
    const explicit = expression
      .replace(/([0-9)])\s*[xX]/g, '$1*x')
      .replace(/[xX]\s*([0-9(])/g, 'x*$1')
      .replace(/[xX]/g, String(value));
    return evaluateArithmetic(explicit);
  }

  let lineOffset = 0;
  for (const line of text.split(/\r?\n/)) {
    for (const match of line.matchAll(equationPattern)) {
      const expression = match[1].trim();
      const sides = expression.split('=');
      if (sides.length !== 2 || !/[xX]/.test(expression)) continue;
      const [left, right] = sides.map((side) => side.trim());
      // Start at x=1 so valid linear forms such as x/2 are supported.
      // Sampling five points also rejects common nonlinear expressions.
      const samplePoints = [1, 2, 3, 4, 5];
      const leftValues = samplePoints.map((value) => evaluateAt(left, value));
      const rightValues = samplePoints.map((value) => evaluateAt(right, value));
      if (leftValues.some((value) => value === null) || rightValues.some((value) => value === null)) continue;

      const l = leftValues as number[];
      const r = rightValues as number[];
      const leftSlope = l[1] - l[0];
      const rightSlope = r[1] - r[0];
      const leftIntercept = l[0] - leftSlope;
      const rightIntercept = r[0] - rightSlope;
      const linearTolerance = 1e-7;
      const leftIsLinear = [2, 3, 4].every((index) => Math.abs(l[index] - (leftIntercept + leftSlope * (index + 1))) < linearTolerance);
      const rightIsLinear = [2, 3, 4].every((index) => Math.abs(r[index] - (rightIntercept + rightSlope * (index + 1))) < linearTolerance);
      if (!leftIsLinear || !rightIsLinear) continue;

      const coefficient = leftSlope - rightSlope;
      if (Math.abs(coefficient) < linearTolerance) continue;
      const answer = (rightIntercept - leftIntercept) / coefficient;
      if (!Number.isFinite(answer)) continue;
      answers.push({
        expression,
        answer: Math.abs(answer) < 1e-10 ? 0 : Number(answer.toFixed(8)),
        position: lineOffset + line.indexOf(expression),
      });
    }
    lineOffset += line.length + 1;
  }
  return answers;
}

export function extractArithmeticAnswers(text: string): Array<{ expression: string; answer: number }> {
  const normalized = normalizeMathText(text);
  const indexedAnswers = [
    ...extractLinearEquationAnswers(normalized),
    ...extractPercentageAnswers(normalized),
  ];
  const seen = new Set(indexedAnswers.map(({ expression }) => expression));
  const equationFreeText = normalized.split(/\r?\n/).map((line) =>
    line.replace(/(?:^|[^A-Za-z])([0-9xX().+\-*/^ \t]+=[0-9xX().+\-*/^ \t]+)(?=$|[^A-Za-z])/g, (match) => ' '.repeat(match.length))
  ).join('\n');
  const pattern = /[\d.()\s]+(?:[+\-*/^][\d.()\s]+)+/g;
  const percentageExpressionPattern = /[\d.()]+[ \t]*%[ \t]*[*/][ \t]*[\d.()]+/g;
  let lineOffset = 0;

  for (const line of equationFreeText.split(/\r?\n/)) {
    const matches = [
      ...line.matchAll(pattern),
      ...line.matchAll(percentageExpressionPattern),
    ].sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
    for (const match of matches) {
      const expression = match[0].trim().replace(/[.,;:!?]+$/, '');
      if (!expression || seen.has(expression)) continue;
      const answer = evaluateArithmetic(expression);
      if (answer === null) continue;
      seen.add(expression);
      indexedAnswers.push({ expression, answer, position: lineOffset + (match.index ?? 0) });
    }
    lineOffset += line.length + 1;
  }

  return indexedAnswers
    .sort((left, right) => left.position - right.position)
    .slice(0, 8)
    .map(({ expression, answer }) => ({ expression, answer }));
}
export function solveOfflinePhotoQuestion(recognizedText: string): string {
  const text = recognizedText.trim();
  if (!text) {
    return 'I could not read clear text in this photo offline. Try a brighter, sharper photo with the whole question visible. No photo was uploaded and no AI credits were used.';
  }

  const answers = extractArithmeticAnswers(text);
  if (answers.length) {
    const solutions = answers.map(({ expression, answer }, index) =>
      `${index + 1}. ${expression} = ${answer}`
    ).join('\n');
    return `Solved on your device — no AI credits used:\n\n${solutions}\n\nThis offline solver handles arithmetic and common percentage questions. It may not yet understand every word problem, handwriting, or complex diagram.\n\nText read from the photo:\n${text}`;
  }

  return `I read this photo on your device without using AI credits, but this offline version could not confidently solve the question yet. It supports arithmetic and common percentage questions; algebra, longer word problems, handwriting, and complex diagrams need further work.\n\nText read from the photo:\n${text}`;
}

export function solveOfflineTextQuestion(question: string): string | null {
  const answers = extractArithmeticAnswers(question);
  if (!answers.length) return null;
  const solutions = answers.map(({ expression, answer }) => `${expression} = ${answer}`).join('\n');
  return `Solved locally — no internet, account session, model download, or AI credits needed:\n\n${solutions}`;
}
