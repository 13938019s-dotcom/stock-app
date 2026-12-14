import { checkPassword, isLoggedIn, makeSessionCookie, passwordConfigured } from './_auth.js';

export const config = { runtime: 'edge' };

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });

export default async function handler(req: Request): Promise<Response> {
  if (!passwordConfigured()) return json(503, { error: 'SITE_PASSWORD not configured' });

  // GET: is this browser logged in?
  if (req.method === 'GET') {
    return (await isLoggedIn(req)) ? json(200, { ok: true }) : json(401, { ok: false });
  }

  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  let password = '';
  try {
    const body = (await req.json()) as { password?: unknown };
    password = typeof body.password === 'string' ? body.password : '';
  } catch {
    return json(400, { error: 'bad request' });
  }

  if (!(await checkPassword(password))) {
    // Slow down guessing a little.
    await new Promise(r => setTimeout(r, 800));
    return json(401, { ok: false });
  }
  return json(200, { ok: true }, { 'Set-Cookie': await makeSessionCookie() });
}
