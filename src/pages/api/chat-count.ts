/**
 * /api/chat-count — global Ask AI question counter backed by Upstash Redis.
 *
 * - GET: read-only, cached at the edge for 60s. Used when the Ask AI panel opens.
 * - POST: increments the counter by 1 after a successful Cloudflare AI Search
 *   answer. Guarded by a same-origin check in production to deter casual
 *   cross-origin/scripted inflation.
 */

import { getChatCount, incrementChatCount } from '../../lib/counter.mjs';
import { buildApiErrorResponse } from '../../lib/agent-negotiation.mjs';

export const prerender = false;

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const secFetchSite = request.headers.get('sec-fetch-site');
  const expectedOrigin = new URL(request.url).origin;

  if (origin) return origin === expectedOrigin;
  if (secFetchSite) return secFetchSite === 'same-origin';
  return process.env.NODE_ENV !== 'production';
}

export async function GET() {
  const count = await getChatCount();
  return new Response(JSON.stringify({ count }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    },
  });
}

export async function POST({ request }: { request: Request }) {
  if (!isSameOrigin(request)) {
    return buildApiErrorResponse({
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
      error: 'Forbidden',
      message: 'POST /api/chat-count only accepts same-origin requests from docs.jmeter.ai.',
      hint: 'Send a GET request to read the counter publicly, or invoke POST from https://docs.jmeter.ai.',
    });
  }

  const count = await incrementChatCount();
  return new Response(JSON.stringify({ count }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
