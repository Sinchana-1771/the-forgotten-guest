// Vercel rewrites every /api/* request to this one function and provides the original tail as __path.
import { handleRequest } from '../server/index.mjs';

export default function handler(req, res) {
  const url = new URL(req.url, 'http://vercel.local');
  const rewrittenPath = url.searchParams.get('__path');
  if (rewrittenPath !== null) {
    url.searchParams.delete('__path');
    const path = rewrittenPath.replace(/^\/+|\/+$/g, '');
    const query = url.searchParams.toString();
    req.url = `/api/${path}${query ? `?${query}` : ''}`;
  }
  return handleRequest(req, res);
}
