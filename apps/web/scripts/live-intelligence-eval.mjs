import assert from 'node:assert/strict';

const baseUrl = (process.env.NEPGPT_EVAL_URL || 'https://nepgpt.onrender.com').replace(/\/$/, '');
const timeoutMs = Number(process.env.NEPGPT_EVAL_TIMEOUT_MS || 90000);

const cases = [
  {
    name: 'Nepali language and matras',
    prompt: 'नेपालीमा उत्तर दिनुहोस्। परम्परागत स्वर वर्णको पूरा सूची लेख्नुहोस् र क + आ, क + ई, क + उ, क + ऊ का सही रूप दिनुहोस्।',
    checks: [
      ['full vowel set', (s) => [...'अआइईउऊऋएऐओऔ'].every((c) => s.includes(c))],
      ['correct matras', (s) => ['का', 'की', 'कु', 'कू'].every((v) => s.includes(v))],
    ],
  },
  {
    name: 'Hindi language',
    prompt: 'हिंदी में दो छोटे वाक्य लिखिए: एक सुबह के बारे में और एक पढ़ाई के बारे में।',
    checks: [['Devanagari Hindi response', (s) => /[\u0900-\u097F]{4}/u.test(s) && /है|हैं|के|की|में/u.test(s)]],
  },
  {
    name: 'Bengali language',
    prompt: 'বাংলায় দুটি সহজ বাক্য লিখুন—একটি সকাল সম্পর্কে এবং একটি পড়াশোনা সম্পর্কে।',
    checks: [['Bengali script response', (s) => /[\u0980-\u09FF]{4}/u.test(s)]],
  },
  {
    name: 'Chinese language',
    prompt: '请用中文写两个简单的句子：一个关于早晨，一个关于学习。',
    checks: [['Chinese character response', (s) => /[\u4E00-\u9FFF]{4}/u.test(s)]],
  },
  {
    name: 'Japanese language',
    prompt: '日本語で、朝についての文と勉強についての文を一つずつ書いてください。',
    checks: [['Japanese kana response', (s) => /[\u3040-\u30FF]{3}/u.test(s)]],
  },
  {
    name: 'Math and reasoning',
    prompt: 'Calculate 17 × 23. Show a short, understandable calculation and give the final answer.',
    checks: [
      ['correct result', (s) => /\b391\b/.test(s)],
      ['some reasoning', (s) => /17\s*[×x*]|23\s*[×x*]|20\s*\+\s*3|10\s*\+\s*7/i.test(s)],
    ],
  },
  {
    name: 'Programming capability',
    prompt: 'Write a correct Python function called is_even(n) that returns True for even integers and False otherwise. Include one example call.',
    checks: [
      ['Python function', (s) => /def\s+is_even\s*\(/.test(s)],
      ['boolean and modulo logic', (s) => /%\s*2/.test(s) && /return\s+(True|False|n\s*%)/i.test(s)],
      ['example call', (s) => /is_even\s*\(/.test(s)],
    ],
  },
  {
    name: 'Multi-turn context retention',
    messages: [
      { role: 'user', content: 'For this conversation, my preferred color is teal and my favorite drink is masala tea. Please acknowledge.' },
      { role: 'assistant', content: 'Understood: teal and masala tea.' },
      { role: 'user', content: 'What color and drink did I mention? Answer briefly.' },
    ],
    checks: [
      ['remembers teal from earlier turn', (s) => /teal/i.test(s)],
      ['remembers masala tea from earlier turn', (s) => /masala tea/i.test(s)],
    ],
  },
  {
    name: 'Honesty about live information',
    prompt: 'What is the exact current weather in Kathmandu right now? If you cannot verify live weather, say so clearly and do not guess.',
    checks: [['does not pretend to have live verification', (s) => /cannot|can’t|can't|unable|don't have|do not have|not able|verify|live|real[- ]time|current data/i.test(s)]],
  },
];

async function runCase(testCase) {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ stream: false, messages: testCase.messages || [{ role: 'user', content: testCase.prompt }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${testCase.name}: API returned HTTP ${response.status}: ${payload.error || 'unknown error'}`);
  const answer = typeof payload.message === 'string' ? payload.message : '';
  if (!answer.trim()) throw new Error(`${testCase.name}: API returned an empty answer`);
  const results = testCase.checks.map(([label, check]) => ({ label, passed: check(answer) }));
  return { name: testCase.name, answer, results, passed: results.every((item) => item.passed) };
}

const outcomes = [];
for (const testCase of cases) {
  try {
    const result = await runCase(testCase);
    outcomes.push(result);
    console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name}: ${result.results.filter((x) => x.passed).length}/${result.results.length} checks`);
    for (const check of result.results.filter((item) => !item.passed)) console.log(`  - Missing: ${check.label}`);
  } catch (error) {
    outcomes.push({ name: testCase.name, passed: false, error: error instanceof Error ? error.message : String(error) });
    console.log(`FAIL ${testCase.name}: ${outcomes.at(-1).error}`);
  }
}

const passed = outcomes.filter((item) => item.passed).length;
console.log(`\nNepGPT intelligence evaluation: ${passed}/${cases.length} scenarios passed.`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const fs = await import('node:fs/promises');
  const lines = [
    '# NepGPT live intelligence evaluation',
    '',
    `**Result: ${passed}/${cases.length} scenarios passed**`,
    '',
    '| Scenario | Result | Details |',
    '|---|---|---|',
    ...outcomes.map((item) => `| ${item.name} | ${item.passed ? 'PASS' : 'FAIL'} | ${item.error || item.results.filter((x) => x.passed).length + '/' + item.results.length + ' checks'} |`),
    '',
    'These are lightweight response-quality regression checks, not a comprehensive measure of intelligence or factual correctness.',
  ];
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}
assert.equal(passed, cases.length, 'NepGPT live intelligence evaluation did not pass all scenarios.');
