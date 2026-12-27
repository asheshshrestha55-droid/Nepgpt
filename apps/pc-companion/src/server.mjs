import http from 'node:http';
import os from 'node:os';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.NEPGPT_PC_PORT || 47831);
const TOKEN = process.env.NEPGPT_PC_TOKEN || randomBytes(32).toString('hex');
const MAX_BODY = 1024;
const APPS = Object.freeze({
  notepad: 'notepad.exe',
  calculator: 'calc.exe',
  explorer: 'explorer.exe',
  paint: 'mspaint.exe',
  chrome: 'chrome.exe',
  edge: 'msedge.exe',
  vscode: 'code.exe',
  terminal: 'wt.exe'
});
const MEDIA_KEYS = Object.freeze({
  play_pause: 0xB3,
  next: 0xB0,
  previous: 0xB1,
  volume_up: 0xAF,
  volume_down: 0xAE,
  mute: 0xAD
});

export function validateCommand(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (body.action === 'open_app' && typeof body.app === 'string' && Object.hasOwn(APPS, body.app)) {
    return { kind: 'app', executable: APPS[body.app] };
  }
  if (body.action === 'media' && typeof body.control === 'string' && Object.hasOwn(MEDIA_KEYS, body.control)) {
    return { kind: 'media', key: MEDIA_KEYS[body.control] };
  }
  if (body.action === 'lock_pc') return { kind: 'lock' };
  return null;
}

function isPrivateAddress(address = '') {
  const value = address.replace(/^::ffff:/i, '');
  return value === '::1' || value.startsWith('127.') || value.startsWith('10.')
    || value.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(value)
    || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:');
}

function safeTokenEqual(received) {
  if (typeof received !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY) throw new Error('Request too large');
  }
  return JSON.parse(raw || '{}');
}

function execute(command) {
  return new Promise((resolve, reject) => {
    let executable;
    let args = [];
    if (command.kind === 'app') {
      executable = 'powershell.exe';
      args = ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $args[0]', command.executable];
    } else if (command.kind === 'media') {
      const script = "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class NepGptKeys { [DllImport(\\"user32.dll\\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo); }'; [NepGptKeys]::keybd_event([byte]$args[0],0,0,[UIntPtr]::Zero)";
      executable = 'powershell.exe';
      args = ['-NoProfile', '-NonInteractive', '-Command', script, String(command.key)];
    } else {
      executable = 'rundll32.exe';
      args = ['user32.dll,LockWorkStation'];
    }
    const child = spawn(executable, args, { windowsHide: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => resolve());
  });
}

export function createCompanionServer() {
  return http.createServer(async (req, res) => {
    const address = req.socket.remoteAddress || '';
    if (!isPrivateAddress(address)) return json(res, 403, { error: 'Local network connections only.' });
    if (req.method === 'GET' && req.url === '/health') return json(res, 200, { service: 'NepGPT Windows Companion', version: 1, authentication: 'token-required' });
    if (req.method !== 'POST' || req.url !== '/v1/command') return json(res, 404, { error: 'Not found.' });
    if (!safeTokenEqual(req.headers.authorization?.replace(/^Bearer\s+/i, ''))) return json(res, 401, { error: 'Pairing token is missing or invalid.' });
    try {
      const body = await readJson(req);
      const command = validateCommand(body);
      if (!command) return json(res, 400, { error: 'Unsupported command.' });
      await execute(command);
      return json(res, 200, { ok: true, message: command.kind === 'lock' ? 'Lock command sent.' : 'Command sent to Windows.' });
    } catch (error) {
      return json(res, 400, { error: error instanceof Error ? error.message : 'Invalid request.' });
    }
  });
}

function printConnectionInfo() {
  const addresses = Object.values(os.networkInterfaces()).flat().filter((entry) => entry && entry.family === 'IPv4' && !entry.internal).map((entry) => entry.address);
  console.log('NepGPT Windows Companion is running.');
  console.log('Add one of these PC addresses in NepGPT:');
  for (const address of addresses) console.log(`  http://${address}:${PORT}`);
  console.log('Pairing token (keep private):');
  console.log(TOKEN);
  console.log('Stop the companion with Ctrl+C. Do not share this token.');
}

if (process.argv[1] && new URL(import.meta.url).pathname.toLowerCase() === process.argv[1].replaceAll('\\', '/').toLowerCase()) {
  if (process.platform !== 'win32') {
    console.error('The NepGPT PC companion currently supports Windows 10/11 only.');
    process.exitCode = 1;
  } else {
    createCompanionServer().listen(PORT, '0.0.0.0', printConnectionInfo);
  }
}
