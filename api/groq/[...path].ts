import { makeProxy } from '../_proxy.js';
import { isLoggedIn, unauthorized } from '../_auth.js';
export const config = { runtime: 'edge' };
const proxy = makeProxy('https://api.groq.com');
export default async function handler(req: Request): Promise<Response> {
  if (!(await isLoggedIn(req))) return unauthorized();
  return proxy(req);
}
