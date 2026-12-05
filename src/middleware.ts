/**
 * Astro middleware providing local `astro dev` / `astro preview` parity with
 * src/worker.ts for homepage Markdown negotiation, agent-friendly 404s, and
 * structured `/api/*` JSON errors.
 */

import { defineMiddleware } from 'astro:middleware';
import {
  wantsMarkdown,
  ensureVaryAccept,
  buildHomepageMarkdownResponse,
  buildNotFoundMarkdownResponse,
  normalizeApiErrorResponse,
} from './lib/agent-negotiation.mjs';

export const onRequest = defineMiddleware(async (context, next) => {
  const { request } = context;
  const url = new URL(request.url);
  const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
  const isHome = url.pathname === '/';

  if (isHome && (request.method === 'GET' || request.method === 'HEAD') && wantsMarkdown(request)) {
    const mdRes = buildHomepageMarkdownResponse();
    return request.method === 'HEAD'
      ? new Response(null, { status: mdRes.status, headers: mdRes.headers })
      : mdRes;
  }

  const response = await next();

  if (isApi && response.status >= 400) {
    return normalizeApiErrorResponse(request, response);
  }

  if (!isApi && response.status === 404) {
    if (wantsMarkdown(request)) {
      const md404 = buildNotFoundMarkdownResponse(url.pathname);
      return request.method === 'HEAD'
        ? new Response(null, { status: 404, statusText: 'Not Found', headers: md404.headers })
        : md404;
    }
    return ensureVaryAccept(response);
  }

  if (isHome) {
    return ensureVaryAccept(response);
  }

  return response;
});
