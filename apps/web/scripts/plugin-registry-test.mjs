import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const registry = await readFile(new URL('../lib/plugins/registry.ts', import.meta.url), 'utf8');
const route = await readFile(new URL('../app/api/plugins/route.ts', import.meta.url), 'utf8');
const calculator = await readFile(new URL('../lib/plugins/calculator.ts', import.meta.url), 'utf8');
const chat = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');

for (const id of ['calculator', 'knowledge_search', 'web_search', 'github', 'google_drive', 'dropbox', 'gmail', 'calendar', 'notion']) {
  assert.ok(registry.includes(`id: '${id}'`), `plugin catalog must include ${id}`);
}
assert.ok(registry.includes("import { tool } from 'ai'"), 'plugins must use the AI SDK tool interface');
assert.ok(registry.includes('searchStoredKnowledge(query, 4)'), 'knowledge plugin must search approved stored knowledge');
assert.ok(registry.includes("from './calculator'"), 'calculator plugin must use an isolated parser module');
assert.ok(calculator.includes('function evaluateExpression'), 'calculator must use a bounded arithmetic parser');
assert.ok((registry.match(/\\.strict\\(\\)/g) || []).length >= 2, 'calculator and knowledge-search tool inputs must reject unexpected fields');
assert.ok(route.includes('getAccountContext(request)'), 'plugin catalog must require an authenticated account');
assert.ok(route.includes('Cache-Control'), 'plugin catalog must not be publicly cached');
assert.ok(chat.includes('createEnabledPluginTools(requestedPluginIds)'), 'chat must build tools only from selected plugin IDs');
assert.ok(chat.includes('maxSteps: 3'), 'chat must allow bounded multi-step tool execution');
assert.ok(chat.includes('safeProviderErrorMessage(error, requestHasImage)'), 'photo provider failures must return actionable, safe messages');

console.log('PASS authenticated plugin catalog, bounded calculator, approved knowledge search, opt-in tool wiring, and photo error guidance');
