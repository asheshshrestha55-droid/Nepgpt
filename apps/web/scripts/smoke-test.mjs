import assert from 'node:assert/strict';

const baseUrl = process.env.NEPGPT_BASE_URL ?? 'http://127.0.0.1:3000';

async function checkHealth() {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200, 'health endpoint should return HTTP 200');
  const body = await response.json();
  assert.equal(body.status, 'ok', 'health endpoint should report status=ok');
  assert.equal(body.service, 'nepgpt-web', 'health endpoint should identify the web service');
  console.log('PASS health endpoint');
}


async function checkAccountRoutes() {
  for (const path of ['/auth/sign-up', '/auth/sign-in']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should be available to new and returning users`);
  }

  const [conversations, adminAccounts] = await Promise.all([
    fetch(`${baseUrl}/api/conversations`),
    fetch(`${baseUrl}/api/admin/accounts`),
  ]);
  assert.equal(conversations.status, 401, 'conversation history must require a signed-in account');
  assert.equal(adminAccounts.status, 401, 'admin account list must require a signed-in admin');
  console.log('PASS sign-up/sign-in pages and private account API protection');
}

async function checkTrainingProtection() {
  const requests = [
    fetch(`${baseUrl}/api/training`),
    fetch(`${baseUrl}/api/training`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'CI test', category: 'General knowledge', content: 'Must not be saved.' }),
    }),
    fetch(`${baseUrl}/api/training`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000', review_status: 'approved' }),
    }),
  ];
  const responses = await Promise.all(requests);
  for (const response of responses) {
    assert.equal(response.status, 401, 'Training Studio must reject unauthenticated read and write requests');
  }
  console.log('PASS Training Studio protects GET, POST, and PATCH without an admin token');
}

async function checkKnowledgeCatalog() {
  const response = await fetch(`${baseUrl}/api/knowledge`);
  assert.equal(response.status, 200, 'knowledge catalog should return HTTP 200');
  const body = await response.json();
  const languageCodes = body.languages?.map((language) => language.code) ?? [];
  for (const code of ['en', 'ne', 'hi', 'bn', 'zh', 'ja']) {
    assert.ok(languageCodes.includes(code), `knowledge catalog should include language ${code}`);
  }
  assert.ok(Array.isArray(body.categories) && body.categories.length >= 7, 'knowledge catalog should include all knowledge categories');
  assert.ok(Array.isArray(body.documents) && body.documents.length > 0, 'knowledge catalog should expose starter documents');
  console.log('PASS knowledge catalog languages, categories, and starter documents');
}

async function checkChatValidation() {
  const cases = [
    {
      name: 'malformed JSON',
      body: '{"messages":',
      expectedStatus: 400,
      expectedError: 'Request body must be valid JSON.',
    },
    {
      name: 'non-object JSON',
      body: JSON.stringify(['not', 'an', 'object']),
      expectedStatus: 400,
      expectedError: 'Request body must be a JSON object.',
    },
    {
      name: 'empty messages',
      body: JSON.stringify({ messages: [] }),
      expectedStatus: 400,
      expectedError: 'Send between 1 and 40 messages.',
    },
    {
      name: 'oversized request',
      body: JSON.stringify({ messages: [{ role: 'user', content: 'x'.repeat(5 * 1024 * 1024 + 1024) }] }),
      expectedStatus: 413,
      expectedError: 'Request is too large. Please shorten the conversation and try again.',
    },
  ];

  for (const testCase of cases) {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: testCase.body,
    });
    assert.equal(response.status, testCase.expectedStatus, `${testCase.name} should return HTTP ${testCase.expectedStatus}`);
    const body = await response.json();
    assert.equal(body.error, testCase.expectedError, `${testCase.name} should return a safe validation message`);
  }
  const chunkedBody = JSON.stringify({
    messages: [{ role: 'user', content: 'x'.repeat(5 * 1024 * 1024 + 1024) }],
  });
  const chunkedResponse = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode(chunkedBody);
        controller.enqueue(bytes.slice(0, 200 * 1024));
        controller.enqueue(bytes.slice(200 * 1024));
        controller.close();
      },
    }),
    duplex: 'half',
  });
  assert.equal(chunkedResponse.status, 413, 'oversized chunked request without content-length should return HTTP 413');
  const chunkedResult = await chunkedResponse.json();
  assert.equal(
    chunkedResult.error,
    'Request is too large. Please shorten the conversation and try again.',
    'oversized chunked request should return a safe validation message',
  );
  console.log('PASS chat rejects malformed, non-object, empty, and oversized requests, including chunked bodies');
}

await checkHealth();
await checkAccountRoutes();
await checkKnowledgeCatalog();
await checkTrainingProtection();
await checkChatValidation();
console.log('All NepGPT API smoke tests passed.');
