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

async function checkTrainingProtection() {
  const response = await fetch(`${baseUrl}/api/training`);
  assert.equal(response.status, 401, 'Training Studio must reject requests without an admin token');
  console.log('PASS Training Studio rejects unauthenticated requests');
}

async function checkChatValidation() {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  });

  // The route checks server configuration before validating the request body.
  // Both outcomes are safe and expected in CI, where Groq credentials are not required.
  assert.ok(
    response.status === 400 || response.status === 503,
    `chat endpoint should reject an empty message list or report missing server configuration; got ${response.status}`,
  );
  const body = await response.json();
  assert.equal(typeof body.error, 'string', 'rejected chat request should return a readable error');
  console.log(`PASS chat rejects empty/unconfigured request (HTTP ${response.status})`);
}

await checkHealth();
await checkTrainingProtection();
await checkChatValidation();
console.log('All NepGPT API smoke tests passed.');
