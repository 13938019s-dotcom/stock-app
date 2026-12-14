// Server-side login for StockIQ.
// The password lives only in the Vercel env var SITE_PASSWORD (never in code).
// Sessions are an HttpOnly cookie signed with SESSION_SECRET (falls back to SITE_PASSWORD).
declare const process: { env: Record<string, string | undefined> };

export const COOKIE_NAME = 'stockiq_session';
const MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year

const enc = new TextEncoder();

function secret(): string | null {
  return process.env.SESSION_SECRET || process.env.SITE_PASSWORD || null;
}

async function hmacHex(key: string, data: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(data));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function passwordConfigured(): boolean {
  return !!process.env.SITE_PASSWORD;
}

// Compares via HMAC so the comparison takes the same time whatever the input.
export async function checkPassword(input: string): Promise<boolean> {
  const pw = process.env.SITE_PASSWORD;
  const key = secret();
  if (!pw || !key) return false;
  const [a, b] = await Promise.all([hmacHex(key, `pw:${input}`), hmacHex(key, `pw:${pw}`)]);
  return safeEqual(a, b);
}

export async function makeSessionCookie(): Promise<string> {
  const key = secret();
  if (!key) throw new Error('not configured');
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const token = `${exp}.${await hmacHex(key, `session:${exp}`)}`;
  return `${COOKIE_NAME}=${token}; Path=/; Max-Age=${MAX_AGE_SEC}; HttpOnly; Secure; SameSite=Strict`;
}

export async function isLoggedIn(req: Request): Promise<boolean> {
  const key = secret();
  if (!key) return false;
  const cookie = req.headers.get('Cookie') ?? '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!m) return false;
  const [expStr, sig] = m[1].split('.');
  const exp = Number(expStr);
  if (!exp || !sig || exp < Date.now() / 1000) return false;
  return safeEqual(sig, await hmacHex(key, `session:${exp}`));
}

export function unauthorized(): Response {
  return new Response(JSON.stringify({ error: 'login required' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
