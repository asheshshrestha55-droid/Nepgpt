function tokenize(expression: string): string[] | null {
  const compact = expression.replace(/\\s+/g, '');
  const tokens = compact.match(/(?:\\d+(?:\\.\\d*)?|\\.\\d+|[()+\\-*/^%])/g);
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
      if (!token || !/^(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/.test(token)) throw new Error('Expected a number');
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
    .replace(/[\\u0966-\\u096f]/g, (character) => String(character.charCodeAt(0) - 0x0966))
    .replace(/[\\u0660-\\u0669]/g, (character) => String(character.charCodeAt(0) - 0x0660))
    .replace(/[\\u06f0-\\u06f9]/g, (character) => String(character.charCodeAt(0) - 0x06f0))
    .replace(/×/g, '*')
    .replace(/[÷／]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[＝]/g, '=');
}

function extractPercentageAnswers(normalized: string): Array<{ expression: string; answer: number }> {
  const answers: Array<{ expression: string; answer: number }> = [];
  const seen = new Set<string>();
  const percent = '(?:%|percent(?:age)?|per\\s*cent|प्रतिशत|パーセント)';
  const number = '(\\d+(?:\\.\\d+)?|\\.\\d+)';

  // Percentage-first forms: "25% of 80", "25 percent of 80",
  // "२५ प्रतिशत ८० को", and equivalent short prompts.
  const percentageFirst = new RegExp(`(?<![\\d.])${number}\\s*${percent}\\s*(?:(?:of|को|का|की|の)\\s*)?${number}(?![\\d.])`, 'giu');
  for (const match of normalized.matchAll(percentageFirst)) {
    const percentage = Number(match[1]);
    const base = Number(match[2]);
    if (!Number.isFinite(percentage) || !Number.isFinite(base)) continue;
    const expression = `${percentage}% of ${base}`;
    if (seen.has(expression)) continue;
    seen.add(expression);
    answers.push({ expression, answer: Number((percentage * base / 100).toFixed(8)) });
  }

  // Base-first forms: Nepali/Hindi "80 को/का 25 प्रतिशत" and
  // Japanese "80の25%".
  const baseFirst = new RegExp(`(?<![\\d.])${number}\\s*(?:को|का|की|の)\\s*${number}\\s*${percent}(?![\\d.])`, 'giu');
  for (const match of normalized.matchAll(baseFirst)) {
    const base = Number(match[1]);
    const percentage = Number(match[2]);
    if (!Number.isFinite(percentage) || !Number.isFinite(base)) continue;
    const expression = `${percentage}% of ${base}`;
    if (seen.has(expression)) continue;
    seen.add(expression);
    answers.push({ expression, answer: Number((percentage * base / 100).toFixed(8)) });
  }
  return answers;
}

export function extractArithmeticAnswers(text: string): Array<{ expression: string; answer: number }> {
  const normalized = normalizeMathText(text);
  const answers: Array<{ expression: string; answer: number }> = extractPercentageAnswers(normalized);
  const seen = new Set(answers.map(({ expression }) => expression));
  const pattern = /[\\d.()\\s]+(?:[+\\-*/^%][\\d.()\\s]+|%)/g;

  for (const line of normalized.split(/\\r?\\n/)) {
    for (const match of line.matchAll(pattern)) {
      const expression = match[0].trim().replace(/[.,;:!?]+$/, '');
      if (!expression || seen.has(expression)) continue;
      const answer = evaluateArithmetic(expression);
      if (answer === null) continue;
      seen.add(expression);
      answers.push({ expression, answer });
      if (answers.length >= 8) return answers;
    }
  }
  return answers.slice(0, 8);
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
    ).join('\\n');
    return `Solved on your device — no AI credits used:\\n\\n${solutions}\\n\\nThis offline solver handles arithmetic and common percentage questions. It may not yet understand every word problem, handwriting, or complex diagram.\\n\\nText read from the photo:\\n${text}`;
  }

  return `I read this photo on your device without using AI credits, but this offline version could not confidently solve the question yet. It supports arithmetic and common percentage questions; algebra, longer word problems, handwriting, and complex diagrams need further work.\\n\\nText read from the photo:\\n${text}`;
}

export function solveOfflineTextQuestion(question: string): string | null {
  const answers = extractArithmeticAnswers(question);
  if (!answers.length) return null;
  const solutions = answers.map(({ expression, answer }) => `${expression} = ${answer}`).join('\\n');
  return `Solved locally — no internet, account session, model download, or AI credits needed:\\n\\n${solutions}`;
}
