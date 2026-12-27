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
export function extractArithmeticAnswers(text: string): Array<{ expression: string; answer: number }> {
  const normalized = normalizeMathText(text);
  const indexedAnswers = extractPercentageAnswers(normalized);
  const seen = new Set(indexedAnswers.map(({ expression }) => expression));
  const pattern = /[\d.()\s]+(?:[+\-*/^][\d.()\s]+)+/g;
  const percentageExpressionPattern = /[\d.()]+[ \t]*%[ \t]*[*/][ \t]*[\d.()]+/g;
  let lineOffset = 0;

  for (const line of normalized.split(/\r?\n/)) {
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

type LinearValue = { coefficient: number; constant: number };

function tokenizeLinearExpression(source: string): string[] | null {
  const compact = source.replace(/\s+/g, '').toLowerCase();
  const raw = compact.match(/(?:\d+(?:\.\d*)?|\.\d+|x|[()+\-*/])/g);
  if (!raw || raw.join('') !== compact) return null;
  const tokens: string[] = [];
  for (const token of raw) {
    const previous = tokens[tokens.length - 1];
    if (previous && (previous === 'x' || previous === ')') && (/^(?:\d|x|\()$/.test(token))) tokens.push('*');
    if (previous && /^\d/.test(previous) && (token === 'x' || token === '(')) tokens.push('*');
    tokens.push(token);
  }
  return tokens;
}

function solveLinearEquationLine(line: string): { variable: string; value: number; equation: string; left: LinearValue; right: LinearValue; coefficient: number; constant: number } | null {
  const equalAt = line.indexOf('=');
  if (equalAt < 0 || line.indexOf('=', equalAt + 1) >= 0) return null;
  const leftSource = line.slice(0, equalAt).replace(/^[^0-9xX()+\-*/.]*/, '').trim();
  const rightSource = line.slice(equalAt + 1).replace(/[^0-9xX()+\-*/.]*$/, '').trim();
  if (!/[xX]/.test(leftSource + rightSource)) return null;

  function parse(source: string): LinearValue | null {
    const tokens = tokenizeLinearExpression(source);
    if (!tokens) return null;
    let index = 0;
    const add = (a: LinearValue, b: LinearValue): LinearValue => ({ coefficient: a.coefficient + b.coefficient, constant: a.constant + b.constant });
    const subtract = (a: LinearValue, b: LinearValue): LinearValue => ({ coefficient: a.coefficient - b.coefficient, constant: a.constant - b.constant });
    function factor(): LinearValue {
      const token = tokens[index++];
      if (token === '+') return factor();
      if (token === '-') { const value = factor(); return { coefficient: -value.coefficient, constant: -value.constant }; }
      if (token === '(') {
        const value = expression();
        if (tokens[index++] !== ')') throw new Error('Missing parenthesis');
        return value;
      }
      if (token === 'x') return { coefficient: 1, constant: 0 };
      if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error('Invalid factor');
      return { coefficient: 0, constant: Number(token) };
    }
    function product(): LinearValue {
      let value = factor();
      while (tokens[index] === '*' || tokens[index] === '/') {
        const operator = tokens[index++];
        const next = factor();
        if (operator === '*') {
          if (value.coefficient !== 0 && next.coefficient !== 0) throw new Error('Nonlinear equation');
          value = {
            coefficient: value.coefficient * next.constant + next.coefficient * value.constant,
            constant: value.constant * next.constant,
          };
        } else {
          if (next.coefficient !== 0 || next.constant === 0) throw new Error('Invalid divisor');
          value = { coefficient: value.coefficient / next.constant, constant: value.constant / next.constant };
        }
      }
      return value;
    }
    function expression(): LinearValue {
      let value = product();
      while (tokens[index] === '+' || tokens[index] === '-') {
        const operator = tokens[index++];
        const next = product();
        value = operator === '+' ? add(value, next) : subtract(value, next);
      }
      return value;
    }
    const result = expression();
    if (index !== tokens.length || !Number.isFinite(result.coefficient) || !Number.isFinite(result.constant)) throw new Error('Invalid expression');
    return result;
  }

  try {
    const left = parse(leftSource);
    const right = parse(rightSource);
    if (!left || !right) return null;
    const coefficient = left.coefficient - right.coefficient;
    const constant = right.constant - left.constant;
    if (Math.abs(coefficient) < 1e-12) return null;
    const value = constant / coefficient;
    if (!Number.isFinite(value)) return null;
    return { variable: 'x', value: Math.abs(value) < 1e-10 ? 0 : Number(value.toFixed(8)), equation: leftSource + ' = ' + rightSource, left, right, coefficient, constant };
  } catch {
    return null;
  }
}

function formatLinearSide(value: LinearValue): string {
  const coefficient = Math.abs(value.coefficient) < 1e-10 ? 0 : Number(value.coefficient.toFixed(8));
  const constant = Math.abs(value.constant) < 1e-10 ? 0 : Number(value.constant.toFixed(8));
  const parts: string[] = [];
  if (coefficient !== 0) {
    const magnitude = Math.abs(coefficient);
    parts.push((coefficient < 0 ? '-' : '') + (magnitude === 1 ? '' : magnitude) + 'x');
  }
  if (constant !== 0) {
    const sign = constant < 0 ? '-' : '+';
    parts.push((parts.length ? ' ' + sign + ' ' : constant < 0 ? '-' : '') + Math.abs(constant));
  }
  return parts.join('') || '0';
}

function formatNumber(value: number): string {
  return String(Math.abs(value) < 1e-10 ? 0 : Number(value.toFixed(8)));
}

export function solveOfflineLinearEquations(question: string): string | null {
  const normalized = normalizeMathText(question);
  const solutions = normalized.split(/\\r?\\n/)
    .map(solveLinearEquationLine)
    .filter((item): item is NonNullable<ReturnType<typeof solveLinearEquationLine>> => item !== null)
    .slice(0, 4);
  if (!solutions.length) return null;
  return 'Solved locally — no internet, model download, or AI credits needed:\\n\\n' +
    solutions.map((item, index) => {
      const simplified = formatLinearSide(item.left) + ' = ' + formatLinearSide(item.right);
      const collected = formatNumber(item.coefficient) + 'x = ' + formatNumber(item.constant);
      return (index + 1) + '. ' + item.equation +
        '\\n   Step 1 — simplify both sides: ' + simplified +
        '\\n   Step 2 — collect x terms and constants: ' + collected +
        '\\n   Step 3 — divide by ' + formatNumber(item.coefficient) + ': x = ' + item.value;
    }).join('\\n\\n') +
    '\\n\\nThis offline algebra solver supports linear equations in one variable. It does not guess answers for nonlinear or ambiguous equations.';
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
  const algebraAnswer = solveOfflineLinearEquations(question);
  if (algebraAnswer) return algebraAnswer;
  const answers = extractArithmeticAnswers(question);
  if (!answers.length) return null;
  const solutions = answers.map(({ expression, answer }) => `${expression} = ${answer}`).join('\n');
  return `Solved locally — no internet, account session, model download, or AI credits needed:\n\n${solutions}`;
}
