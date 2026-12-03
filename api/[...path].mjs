// One Node function owns the existing hotel API. Vercel supplies req/res and the route URL.
import { handleRequest } from '../server/index.mjs';

export default function handler(req, res) {
  return handleRequest(req, res);
}
