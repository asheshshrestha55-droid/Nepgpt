const PRIVATE_IPV4 = /^(?:10\\.(?:\\d{1,3}\\.){2}\\d{1,3}|192\\.168\\.(?:\\d{1,3}\\.)\\d{1,3}|172\\.(?:1[6-9]|2\\d|3[01])\\.(?:\\d{1,3}\\.)\\d{1,3})$/;

export function normalizePcAddress(input: string): string {
  const raw = input.trim();
  const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
  if (url.protocol !== 'http:' || !PRIVATE_IPV4.test(url.hostname)) {
    throw new Error('Enter the PC private Wi-Fi address, such as 192.168.1.20:8765.');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter only the PC address and optional port.');
  }
  return url.origin;
}

export async function pairWindowsPc(address: string, pin: string, fetcher: typeof fetch = fetch): Promise<{ address: string; token: string }> {
  const baseUrl = normalizePcAddress(address);
  if (!/^\\d{6}$/.test(pin.trim())) throw new Error('Enter the six-digit pairing code shown on your PC.');
  const response = await fetcher(`${baseUrl}/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pin: pin.trim() }),
  });
  const data = await response.json() as { token?: string; error?: string };
  if (!response.ok || typeof data.token !== 'string' || data.token.length < 32) {
    throw new Error(data.error || 'Could not pair with the Windows PC.');
  }
  return { address: baseUrl, token: data.token };
}

export async function sendWindowsPcCommand(
  address: string,
  token: string,
  action: string,
  app?: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const baseUrl = normalizePcAddress(address);
  if (!token || token.length < 32) throw new Error('Connect your Windows PC in the sidebar first.');
  const response = await fetcher(`${baseUrl}/command`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...(app ? { app } : {}) }),
  });
  const data = await response.json() as { error?: string };
  if (!response.ok) throw new Error(data.error || 'The Windows PC did not accept the command.');
}
