/**
 * Custom Cloudflare Worker entrypoint wrapping @astrojs/cloudflare/handler.
 *
 * Adds three agent-readiness capabilities at the Worker edge without forcing
 * static docs pages through SSR:
 *   1. Homepage (`/`) Markdown content negotiation (`Accept: text/markdown`
 *      serves `/index.md` with `Content-Type: text/markdown; charset=utf-8`
 *      and `Vary: Accept`; `Accept: text/html` serves static HTML with
 *      `Vary: Accept`).
 *   2. Agent-friendly 404s (`Accept: text/markdown` on unknown paths returns
 *      HTTP 404 with `Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`,
 *      and links to docs, sitemap, and llms.txt).
 *   3. Structured JSON errors for `/api/*` (converts any non-JSON 404/405/500
 *      responses on API routes into `{ error, code, message, hint, docs }`).
 */

import { handle } from '@astrojs/cloudflare/handler';
import {
  wantsMarkdown,
  ensureVaryAccept,
  buildHomepageMarkdownResponse,
  buildNotFoundMarkdownResponse,
  normalizeApiErrorResponse,
  buildApiErrorResponse,
  OPENAPI_URL,
  DEVELOPERS_URL,
} from './lib/agent-negotiation.mjs';

interface WorkerEnv {
  ASSETS?: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
  [key: string]: unknown;
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv,
  context: ExecutionContext,
  astroHandler: (req: Request, env: WorkerEnv, ctx: ExecutionContext) => Promise<Response> = handle,
): Promise<Response> {
  const url = new URL(request.url);
  const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
  const isHome = url.pathname === '/';

  // 1. Homepage Markdown negotiation (Accept: text/markdown)
  if (isHome && (request.method === 'GET' || request.method === 'HEAD') && wantsMarkdown(request)) {
    if (env?.ASSETS) {
      const mdUrl = new URL('/index.md', request.url);
      const asset = await env.ASSETS.fetch(new Request(mdUrl, { method: request.method }));
      if (asset.ok) {
        const headers = new Headers(asset.headers);
        headers.set('Content-Type', 'text/markdown; charset=utf-8');
        headers.set('Vary', 'Accept');
        headers.set('X-Robots-Tag', 'noindex');
        return new Response(request.method === 'HEAD' ? null : asset.body, {
          status: 200,
          headers,
        });
      }
    }
    const mdRes = buildHomepageMarkdownResponse();
    return request.method === 'HEAD'
      ? new Response(null, { status: mdRes.status, headers: mdRes.headers })
      : mdRes;
  }

  let response: Response;
  try {
    response = await astroHandler(request, env, context);
  } catch (err: unknown) {
    if (isApi) {
      const detail = err instanceof Error ? err.message : 'Unexpected server error.';
      return buildApiErrorResponse({
        status: 500,
        code: 'INTERNAL_ERROR',
        error: 'Internal server error',
        message: detail,
        hint: `Retry the request shortly or check ${OPENAPI_URL} and ${DEVELOPERS_URL}.`,
      });
    }
    throw err;
  }

  // 2. Structured JSON errors for all /api/* failures
  if (isApi && response.status >= 400) {
    return normalizeApiErrorResponse(request, response);
  }

  // 3. Agent-friendly Markdown 404s for non-API paths
  if (!isApi && response.status === 404) {
    if (wantsMarkdown(request)) {
      const md404 = buildNotFoundMarkdownResponse(url.pathname);
      return request.method === 'HEAD'
        ? new Response(null, { status: 404, statusText: 'Not Found', headers: md404.headers })
        : md404;
    }
    return ensureVaryAccept(response);
  }

  // 4. Ensure Vary: Accept on homepage HTML responses
  if (isHome) {
    return ensureVaryAccept(response);
  }

  return response;
}

export default {
  fetch(request: Request, env: WorkerEnv, context: ExecutionContext) {
    return handleWorkerRequest(request, env, context);
  },
};
