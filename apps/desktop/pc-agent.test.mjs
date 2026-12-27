import test from "node:test";
import assert from "node:assert/strict";
import { createAgentServer, createActionRunner, APP_ACTIONS, isPrivateLanAddress } from "./pc-agent.mjs";

async function withServer(options, fn) {
  const agent = createAgentServer(options);
  await new Promise(resolve => agent.server.listen(0, "127.0.0.1", resolve));
  const address = agent.server.address();
  try {
    await fn(`http://127.0.0.1:${address.port}`, agent);
  } finally {
    await new Promise(resolve => agent.server.close(resolve));
  }
}

test("health endpoint exposes pairing requirement but never the pairing secret", async () => {
  await withServer({ pin: "123456", token: "secret-token", runAction: async () => ({ ok: true }) }, async url => {
    const response = await fetch(url + "/health");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, platform: "windows", pairingRequired: true });
  });
});

test("one-time pairing returns a session token and rejects reuse", async () => {
  await withServer({ pin: "123456", token: "secret-token", runAction: async () => ({ ok: true }) }, async url => {
    const first = await fetch(url + "/pair", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "123456" })
    });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { token: "secret-token" });
    const second = await fetch(url + "/pair", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "123456" })
    });
    assert.equal(second.status, 401);
  });
});

test("commands require the paired bearer token and only pass approved actions", async () => {
  const seen = [];
  await withServer({ pin: "123456", token: "secret-token", runAction: async (action, app) => {
    seen.push([action, app]); return { ok: true };
  } }, async url => {
    const unauthorized = await fetch(url + "/command", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "open-app", app: "calculator" })
    });
    assert.equal(unauthorized.status, 401);
    const authorized = await fetch(url + "/command", {
      method: "POST", headers: {
        "content-type": "application/json", authorization: "Bearer secret-token"
      },
      body: JSON.stringify({ action: "open-app", app: "calculator" })
    });
    assert.equal(authorized.status, 200);
    assert.deepEqual(seen, [["open-app", "calculator"]]);
  });
});

test("oversized request bodies are rejected", async () => {
  await withServer({ pin: "123456", token: "secret-token", runAction: async () => ({ ok: true }) }, async url => {
    const response = await fetch(url + "/pair", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "x".repeat(5000) })
    });
    assert.equal(response.status, 400);
  });
});

test("Windows executor refuses non-Windows hosts and unapproved app names", async () => {
  const runner = createActionRunner({ platform: "linux", spawnProcess: () => {
    throw new Error("must not spawn");
  } });
  await assert.rejects(() => runner("open-app", "calculator"), /runs on Windows/);
  assert.ok(Object.hasOwn(APP_ACTIONS, "calculator"));
  assert.equal(Object.hasOwn(APP_ACTIONS, "powershell.exe"), false);
});

test("companion accepts only loopback and private LAN client addresses", () => {
  assert.equal(isPrivateLanAddress("127.0.0.1"), true);
  assert.equal(isPrivateLanAddress("::1"), true);
  assert.equal(isPrivateLanAddress("::ffff:192.168.1.25"), true);
  assert.equal(isPrivateLanAddress("10.0.0.8"), true);
  assert.equal(isPrivateLanAddress("172.20.1.4"), true);
  assert.equal(isPrivateLanAddress("8.8.8.8"), false);
});
