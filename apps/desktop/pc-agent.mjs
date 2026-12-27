import { createServer } from "node:http";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.NEPGPT_PC_PORT || 8765);
const HOST = process.env.NEPGPT_PC_HOST || "0.0.0.0";
const MAX_BODY = 4096;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;

export const APP_ACTIONS = Object.freeze({
  calculator: 'Start-Process "calc.exe"',
  notepad: 'Start-Process "notepad.exe"',
  explorer: 'Start-Process "explorer.exe"',
  browser: 'Start-Process "https://www.google.com"',
  settings: 'Start-Process "ms-settings:"',
  edge: 'Start-Process "msedge.exe"',
  chrome: 'Start-Process "chrome.exe"'
});

const KEY_CODES = Object.freeze({
  "volume-up": 0xAF,
  "volume-down": 0xAE,
  mute: 0xAD,
  "play-pause": 0xB3,
  "next-track": 0xB0,
  "previous-track": 0xB1
});

const POWERSHELL_PREFIX = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class NepKey { [DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo); }'"
].join("; ");

export function isPrivateLanAddress(address = "") {
  const ip = address.replace(/^::ffff:/i, "");
  return ip === "::1" || ip.startsWith("127.") || ip.startsWith("10.")
    || ip.startsWith("192.168.") || /^172\\.(1[6-9]|2\\d|3[01])\\./.test(ip)
    || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:");
}

export function listLanAddresses() {
  const result = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const item of entries || []) {
      if (item.family === "IPv4" && !item.internal) result.push(item.address);
    }
  }
  return [...new Set(result)];
}

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store"
  });
  res.end(body);
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY) throw new Error("Request too large");
  }
  try {
    return JSON.parse(body || "{}");
  } catch {
    throw new Error("Invalid JSON");
  }
}

function sameSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createActionRunner({ platform = process.platform, spawnProcess = spawn } = {}) {
  return async function runAction(action, app) {
    if (platform !== "win32") throw new Error("The PC companion runs on Windows 10/11.");
    let script;
    if (action === "open-app") {
      if (!Object.hasOwn(APP_ACTIONS, app)) throw new Error("That app is not on the approved list.");
      script = APP_ACTIONS[app];
    } else if (Object.hasOwn(KEY_CODES, action)) {
      const code = KEY_CODES[action];
      script = `${POWERSHELL_PREFIX}; [NepKey]::keybd_event(${code}, 0, 0, [UIntPtr]::Zero); [NepKey]::keybd_event(${code}, 0, 2, [UIntPtr]::Zero)`;
    } else if (action === "lock") {
      script = 'rundll32.exe user32.dll,LockWorkStation';
    } else {
      throw new Error("Unsupported PC action.");
    }

    await new Promise((resolve, reject) => {
      const child = spawnProcess("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script
      ], { windowsHide: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("exit", code => code === 0 ? resolve() : reject(new Error("Windows action failed.")));
    });
    return { ok: true, action, ...(app ? { app } : {}) };
  };
}

export function createAgentServer({
  pin = String(randomInt(100000, 1_000_000)),
  token = randomBytes(32).toString("hex"),
  runAction = createActionRunner(),
  platform = process.platform,
  clock = () => Date.now()
} = {}) {
  let pinUsed = false;
  const requests = new Map();
  const server = createServer(async (req, res) => {
    const ip = req.socket.remoteAddress || "unknown";
    if (!isPrivateLanAddress(ip)) return json(res, 403, { error: "Private LAN connections only." });
    const now = clock();
    const recent = (requests.get(ip) || []).filter(t => now - t < WINDOW_MS);
    if (recent.length >= MAX_REQUESTS) return json(res, 429, { error: "Too many requests." });
    recent.push(now);
    requests.set(ip, recent);

    if (req.method === "GET" && req.url === "/health") {
      return json(res, 200, { ok: true, platform: "windows", pairingRequired: !pinUsed });
    }
    if (req.method !== "POST") return json(res, 404, { error: "Not found." });

    let data;
    try {
      data = await readJson(req);
    } catch (error) {
      return json(res, 400, { error: error.message });
    }

    if (req.url === "/pair") {
      if (pinUsed || !sameSecret(data.pin, pin)) return json(res, 401, { error: "Invalid or expired pairing code." });
      pinUsed = true;
      return json(res, 200, { token });
    }
    if (req.url !== "/command") return json(res, 404, { error: "Not found." });

    const auth = req.headers.authorization || "";
    if (!sameSecret(auth, `Bearer ${token}`)) return json(res, 401, { error: "Pair this phone first." });
    if (typeof data.action !== "string") return json(res, 400, { error: "Missing action." });
    try {
      const result = await runAction(data.action, data.app);
      return json(res, 200, result);
    } catch (error) {
      return json(res, 400, { error: error.message || "Action failed." });
    }
  });

  return { server, pin, token, platform };
}

async function main() {
  if (process.platform !== "win32") {
    console.error("NepGPT Windows Companion must be run on Windows 10/11.");
    process.exitCode = 1;
    return;
  }
  const agent = createAgentServer();
  agent.server.listen(PORT, HOST, () => {
    console.log("\nNepGPT Windows Companion is running.");
    console.log("Pairing code (one use): " + agent.pin);
    console.log("On the same trusted private Wi-Fi, pair with:");
    for (const address of listLanAddresses()) console.log(`  http://${address}:${PORT}`);
    console.log("\nKeep this window open. Stop with Ctrl+C.");
    console.log("Do not expose this HTTP service to the internet or an untrusted network.\n");
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
