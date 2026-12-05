/**
 * /api/share — save an Ask AI conversation and return a shareable URL.
 *
 * Abuse control reuses the chat flow's bot protection: a valid signed
 * session cookie (set by /api/chat after the first Turnstile-verified
 * message) is accepted directly. Without a cookie, a fresh Turnstile
 * token is verified. In dev mode (no TURNSTILE_SECRET_KEY) both checks
 * pass so the feature is testable locally. On top of that, a fixed-window
 * per-IP rate limit caps how many threads one client can publish.
 *
 * Shared pages are intentionally indexable (each thread is a long-tail SEO
 * page), so this endpoint treats abuse as a first-class concern: strict
 * payload caps, bot gating, rate limiting, and the public page renders
 * content through the escape-first sanitizer in src/lib/shared-markdown.mjs.
 *
 * Storage: Upstash Redis via src/lib/share-store.mjs (365-day TTL).
 * Response: `{ id, url }` or `{ error }`. The url uses the request's own
 * origin so preview deployments link to themselves, not production.
 */

import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  createSessionCookie,
  verifySessionCookie,
  parseCookies,
  verifyTurnstileToken,
  getClientIp,
} from '../../lib/session.mjs';
import {
  validateSharePayload,
  saveSharedConversation,
  checkShareRateLimit,
} from '../../lib/share-store.mjs';
import { buildApiErrorResponse } from '../../lib/agent-negotiation.mjs';

export const prerender = false;

const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET_KEY;
const SESSION_SIGNING_KEY = process.env.SESSION_SIGNING_KEY;

// Signing key for the jmeter-ai-session cookie. Uses SESSION_SIGNING_KEY if
// set, otherwise falls back to TURNSTILE_SECRET_KEY so no extra secret is
// required. Fail closed in production when neither is configured.
function getSigningKey(): string | null {
  const key =
    process.env.SESSION_SIGNING_KEY ||
    SESSION_SIGNING_KEY ||
    process.env.TURNSTILE_SECRET_KEY ||
    TURNSTILE_SECRET;
  if (key) return key;
  return process.env.NODE_ENV === 'production' ? null : 'dev-fallback-key';
}

export async function POST({ request }: { request: Request }) {
  let rawMessages: unknown;
  let turnstileToken = '';
  try {
    const body = await request.json();
    rawMessages = body?.messages;
    turnstileToken = typeof body?.turnstileToken === 'string' ? body.turnstileToken : '';
  } catch {
    return buildApiErrorResponse({
      status: 400,
      code: 'INVALID_JSON',
      error: 'Invalid JSON body',
      message: 'The request body could not be parsed as valid JSON.',
      hint: 'Send Content-Type: application/json with a JSON object containing a non-empty messages array.',
    });
  }

  const validation = validateSharePayload(rawMessages);
  if (!validation.ok) {
    return buildApiErrorResponse({
      status: 400,
      code: 'INVALID_PAYLOAD',
      error: validation.error,
      message: validation.error,
      hint: 'Provide a messages array with alternating user and assistant entries following the /api/share schema.',
    });
  }

  // --- Bot protection: session cookie first, Turnstile fallback ---------
  const signingKey = getSigningKey();
  const clientIp = getClientIp(request);
  const cookies = parseCookies(request.headers.get('cookie'));
  const hasValidSession = verifySessionCookie(cookies[SESSION_COOKIE_NAME], signingKey);
  if (!hasValidSession) {
    const verified = await verifyTurnstileToken(turnstileToken, TURNSTILE_SECRET, clientIp);
    if (!verified) {
      return buildApiErrorResponse({
        status: 403,
        code: 'BOT_VERIFICATION_FAILED',
        error: 'Bot verification failed. Please refresh the page and try again.',
        message: 'Bot verification failed. Please refresh the page and try again.',
        hint: 'Provide a valid Cloudflare Turnstile token in turnstileToken or reuse a signed session cookie.',
      });
    }
  }

  // --- Per-IP rate limit -------------------------------------------------
  // Shared pages are indexable, so one Turnstile pass must not allow
  // unlimited UGC publishing. Redis unavailable: degrade to the normal
  // save path (which already returns 503 when Redis is down).
  const rate = await checkShareRateLimit(clientIp);
  if (rate && !rate.allowed) {
    return buildApiErrorResponse({
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many shared conversations from this network. Please try again later.',
      message: 'Too many shared conversations from this network. Please try again later.',
      hint: 'Wait for the rate-limit window to reset before publishing another shared conversation.',
    });
  }

  const id = await saveSharedConversation(validation.messages);
  if (!id) {
    return buildApiErrorResponse({
      status: 503,
      code: 'STORAGE_UNAVAILABLE',
      error: 'Sharing is temporarily unavailable. Please try again later.',
      message: 'Sharing is temporarily unavailable. Please try again later.',
      hint: 'Conversation storage is temporarily unavailable; retry the request after a short delay.',
    });
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  // If the caller proved humanity via Turnstile just now, issue the same
  // session cookie the chat endpoint uses so follow-up shares skip checks.
  // Skipped when no signing key is available (fail closed, no cookies).
  if (!hasValidSession && signingKey) {
    headers['Set-Cookie'] =
      `${SESSION_COOKIE_NAME}=${createSessionCookie(signingKey)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`;
  }

  // Echo the request's own origin so preview deployments mint preview URLs.
  const origin = new URL(request.url).origin;
  return new Response(JSON.stringify({ id, url: `${origin}/shared/${id}/` }), {
    status: 200,
    headers,
  });
}
