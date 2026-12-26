function detectMathLanguage(question: string): 'ne' | 'hi' | 'ja' | 'en' {
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(question)) return 'ja';
  if (/[\p{Script=Devanagari}]/u.test(question)) {
    if (/(नेपाली|नेपालको|नेपालमा|मात्रा|छु|छ|छन्|हुन्छ|गर्नु|कसरी|लाई|बाट|को|विधि|गणितको|पढाइ|अध्ययन)/u.test(question)) return 'ne';
    if (/(हिंदी|हिन्दी|है|हैं|का|की|के|में|क्या|क्यों|और|पद्धति|करना|बताइए|बताओ)/u.test(question)) return 'hi';
  }
  return 'en';
}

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
    const language = detectMathLanguage(text);
    const heading = language === 'ne'
      ? 'तपाईंको उपकरणमै हल गरियो — इन्टरनेट वा AI क्रेडिट आवश्यक छैन:'
      : language === 'hi'
        ? 'आपके डिवाइस पर हल किया गया — इंटरनेट या AI क्रेडिट की आवश्यकता नहीं:'
        : language === 'ja'
          ? '端末内で計算しました。インターネットやAIクレジットは不要です:'
          : 'Solved on your device — no AI credits used:';
    const explanation = language === 'ne'
      ? 'यो अफलाइन समाधानले अंकगणित र सामान्य प्रतिशतका प्रश्न हल गर्छ। सबै शब्दसमस्या वा जटिल चित्र अझै बुझ्न सक्दैन।'
      : language === 'hi'
        ? 'यह ऑफलाइन समाधान अंकगणित और सामान्य प्रतिशत के प्रश्न हल करता है। यह अभी हर शब्द-समस्या या जटिल चित्र नहीं समझ सकता।'
        : language === 'ja'
          ? 'このオフライン機能は計算と一般的な百分率の問題に対応します。すべての文章題や複雑な図を理解できるわけではありません。'
          : 'This offline solver handles arithmetic and common percentage questions. It may not yet understand every word problem or complex diagram.';
    const readTextLabel = language === 'ne'
      ? 'तस्बिरबाट पढिएको पाठ:'
      : language === 'hi'
        ? 'तस्वीर से पढ़ा गया पाठ:'
        : language === 'ja'
          ? '写真から読み取ったテキスト:'
          : 'Text read from the photo:';
    return `${heading}\n\n${solutions}\n\n${explanation}\n\n${readTextLabel}\n${text}`;
  }

  const language = detectMathLanguage(text);
  const message = language === 'ne'
    ? 'मैले तस्बिरको पाठ उपकरणमै पढेँ, तर यो अफलाइन संस्करणले प्रश्न विश्वस्त रूपमा हल गर्न सकेन। कुनै AI क्रेडिट प्रयोग गरिएको छैन।'
    : language === 'hi'
      ? 'मैंने तस्वीर का पाठ डिवाइस पर पढ़ा, लेकिन यह ऑफलाइन संस्करण प्रश्न को भरोसे से हल नहीं कर सका। कोई AI क्रेडिट उपयोग नहीं हुआ।'
      : language === 'ja'
        ? '写真の文字を端末内で読み取りましたが、このオフライン版では問題を確実に解けませんでした。AIクレジットは使用していません。'
        : 'I read this photo on your device, but this offline version could not confidently solve the question yet. No AI credits were used.';
  return `${message}\n\nText read from the photo:\n${text}`;
}

export function solveOfflineTextQuestion(question: string): string | null {
  const answers = extractArithmeticAnswers(question);
  if (!answers.length) return null;
  const solutions = answers.map(({ expression, answer }) => `${expression} = ${answer}`).join('\n');
  const language = detectMathLanguage(question);
  const heading = language === 'ne'
    ? 'स्थानीय रूपमा हल गरियो — इन्टरनेट, मोडेल डाउनलोड वा AI क्रेडिट आवश्यक छैन:'
    : language === 'hi'
      ? 'स्थानीय रूप से हल किया गया — इंटरनेट, मॉडल डाउनलोड या AI क्रेडिट की आवश्यकता नहीं:'
      : language === 'ja'
        ? '端末内で計算しました。インターネット、モデルのダウンロード、AIクレジットは不要です:'
        : 'Solved locally — no internet, account session, model download, or AI credits needed:';
  return `${heading}\n\n${solutions}`;
}
