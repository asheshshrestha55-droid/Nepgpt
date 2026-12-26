export function evaluateExpression(source: string): number | null {
  const input = source.replace(/\s+/g, '');
  if (!input || input.length > 200 || !/^[0-9.+*/^()\-]+$/.test(input)) return null;
  const matchedTokens = input.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/^])/g);
  if (!matchedTokens || matchedTokens.join('') !== input || matchedTokens.length > 80) return null;
  const tokens: string[] = matchedTokens;
  let index = 0;
  function primary(): number {
    const token = tokens[index++];
    if (token === '+') return primary();
    if (token === '-') return -primary();
    if (token === '(') {
      const result = addSub();
      if (tokens[index++] !== ')') throw new Error('parenthesis');
      return result;
    }
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error('number');
    return Number(token);
  }
  function power(): number {
    const left = primary();
    if (tokens[index] === '^') { index++; return Math.pow(left, power()); }
    return left;
  }
  function multiplyDivide(): number {
    let result = power();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const operator = tokens[index++];
      const right = power();
      if (operator === '/' && right === 0) throw new Error('division_by_zero');
      result = operator === '*' ? result * right : result / right;
    }
    return result;
  }
  function addSub(): number {
    let result = multiplyDivide();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const operator = tokens[index++];
      const right = multiplyDivide();
      result = operator === '+' ? result + right : result - right;
    }
    return result;
  }
  try {
    const result = addSub();
    if (index !== tokens.length || !Number.isFinite(result) || Math.abs(result) > 1e15) return null;
    return Number(result.toPrecision(12));
  } catch {
    return null;
  }
}

