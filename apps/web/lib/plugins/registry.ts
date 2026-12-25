import { tool } from 'ai';
import { searchStoredKnowledge } from '../db';

export const DEFAULT_PLUGIN_IDS = ['calculator', 'knowledge_search'] as const;

export type PluginManifest = {
  id: string;
  name: string;
  description: string;
  category: string;
  available: boolean;
  requiresConnection: boolean;
};

const PLUGIN_CATALOG: PluginManifest[] = [
  { id: 'calculator', name: 'Calculator', description: 'Solve arithmetic expressions and check calculations.', category: 'Productivity', available: true, requiresConnection: false },
  { id: 'knowledge_search', name: 'NepGPT Knowledge Library', description: 'Search approved NepGPT learning notes and reference documents.', category: 'Research', available: true, requiresConnection: false },
  { id: 'web_search', name: 'Web Search', description: 'Search current websites and return source links.', category: 'Research', available: false, requiresConnection: true },
  { id: 'github', name: 'GitHub', description: 'Connect repositories, issues, pull requests, and code.', category: 'Development', available: false, requiresConnection: true },
  { id: 'google_drive', name: 'Google Drive', description: 'Find and use files from your Google Drive.', category: 'Files', available: false, requiresConnection: true },
  { id: 'dropbox', name: 'Dropbox', description: 'Search and work with files in Dropbox.', category: 'Files', available: false, requiresConnection: true },
  { id: 'gmail', name: 'Gmail', description: 'Search messages and prepare email actions with permission.', category: 'Communication', available: false, requiresConnection: true },
  { id: 'calendar', name: 'Calendar', description: 'Read and manage calendar events with permission.', category: 'Productivity', available: false, requiresConnection: true },
  { id: 'notion', name: 'Notion', description: 'Search and organize your Notion workspace.', category: 'Productivity', available: false, requiresConnection: true },
];

export function getPluginCatalog(): PluginManifest[] {
  return PLUGIN_CATALOG.map((plugin) => ({ ...plugin }));
}

function evaluateExpression(source: string): number | null {
  const input = source.replace(/\\s+/g, '');
  if (!input || input.length > 200 || !/^[0-9.+*/^()\\-]+$/.test(input)) return null;
  const tokens = input.match(/(?:\\d+(?:\\.\\d*)?|\\.\\d+|[()+\\-*/^])/g);
  if (!tokens || tokens.join('') !== input || tokens.length > 80) return null;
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
    if (!token || !/^(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/.test(token)) throw new Error('number');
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

export function createEnabledPluginTools(pluginIds: string[]) {
  const enabled = new Set(pluginIds);
  const tools: Record<string, any> = {};

  if (enabled.has('calculator')) {
    tools.calculate = tool({
      description: 'Evaluate a basic arithmetic expression exactly. Use for calculations instead of guessing. Supports +, -, *, /, ^, decimals, and parentheses.',
      parameters: {
        type: 'object',
        properties: { expression: { type: 'string', maxLength: 200, description: 'The arithmetic expression to evaluate, without prose.' } },
        required: ['expression'],
        additionalProperties: false,
      },
      execute: async ({ expression }: { expression: string }) => {
        const result = evaluateExpression(expression);
        return result === null
          ? { ok: false, message: 'Expression is invalid or outside the supported arithmetic range.' }
          : { ok: true, expression, result };
      },
    });
  }

  if (enabled.has('knowledge_search')) {
    tools.search_knowledge = tool({
      description: 'Search NepGPT approved knowledge-library documents for relevant facts, language notes, or study material. Use this when the answer needs stored reference material.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', minLength: 2, maxLength: 500, description: 'A concise search phrase.' } },
        required: ['query'],
        additionalProperties: false,
      },
      execute: async ({ query }: { query: string }) => {
        const documents = await searchStoredKnowledge(query, 4);
        return {
          count: documents.length,
          results: documents.map((document: any) => ({
            title: String(document.title || '').slice(0, 160),
            category: String(document.category || '').slice(0, 80),
            language: String(document.language || '').slice(0, 40),
            excerpt: String(document.content || '').slice(0, 1800),
            sourceUrl: typeof document.source_url === 'string' ? document.source_url : null,
          })),
        };
      },
    });
  }

  return tools;
}
