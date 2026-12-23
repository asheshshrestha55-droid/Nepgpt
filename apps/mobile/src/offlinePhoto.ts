import MlkitOcr, { type DetectorType } from 'rn-mlkit-ocr';

const OCR_SCRIPTS: DetectorType[] = ['latin', 'devanagari', 'japanese'];

export async function recognizePhotoOffline(uri: string): Promise<string> {
  const installed = await MlkitOcr.getAvailableLanguages();
  const scripts = OCR_SCRIPTS.filter((script) => installed.includes(script));
  const recognized: string[] = [];

  for (const script of scripts) {
    try {
      const result = await MlkitOcr.recognizeText(uri, script);
      const value = result.text?.trim();
      if (value && !recognized.some((existing) => existing === value)) recognized.push(value);
    } catch {
      // A failed script detector should not prevent the other offline detectors from running.
    }
  }

  return recognized.join('\n\n').trim();
}

function tokenize(expression: string): string[] | null {
  const compact = expression.replace(/\s+/g, '');
  const tokens = compact.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/^])/g);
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
    if (token === '(') {
      const value = addSub();
      if (tokens[index++] !== ')') throw new Error('Missing closing parenthesis');
      return value;
    }
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error('Expected a number');
    return Number(token);
  }

  function power(): number {
    let value = primary();
    if (tokens[index] === '^') {
      index++;
      value = Math.pow(value, power());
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
    .replace(/[０-９]/g, (character) => String(character.charCodeAt(0) - 0xff10))
    .replace(/×/g, '*')
    .replace(/[÷／]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[＝]/g, '=');
}

export function extractArithmeticAnswers(text: string): Array<{ expression: string; answer: number }> {
  const normalized = normalizeMathText(text);
  const answers: Array<{ expression: string; answer: number }> = [];
  const seen = new Set<string>();
  const pattern = /[\d.()\s]+(?:[+\-*/^][\d.()\s]+)+/g;

  for (const line of normalized.split(/\r?\n/)) {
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
  return answers;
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
    return `Solved on your device — no AI credits used:\n\n${solutions}\n\nThis first offline version solves arithmetic expressions. It may not yet understand word problems, handwriting, or complex diagrams.\n\nText read from the photo:\n${text}`;
  }

  return `I read this photo on your device without using AI credits, but this first offline version could not confidently solve the question yet. It currently solves arithmetic expressions; algebra, word problems, handwriting, and complex diagrams need further work.\n\nText read from the photo:\n${text}`;
}
