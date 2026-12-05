/**
 * Shared HTTP content-negotiation and structured error helpers for AI agents.
 *
 * Used by:
 *   - src/worker.ts (Cloudflare Worker entrypoint for /, /api/*, and 404s)
 *   - src/middleware.ts (Astro dev/preview parity)
 *   - src/pages/api/* (consistent JSON error payloads)
 *   - scripts/generate-page-markdown.mjs (static dist/client/index.md twin)
 */

export const SITE_ORIGIN = 'https://docs.jmeter.ai';
export const OPENAPI_URL = `${SITE_ORIGIN}/openapi.json`;
export const DEVELOPERS_URL = `${SITE_ORIGIN}/developers/`;
export const LLMS_TXT_URL = `${SITE_ORIGIN}/llms.txt`;
export const SITEMAP_URL = `${SITE_ORIGIN}/sitemap-index.xml`;

const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';
const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';

/**
 * Parse an HTTP Accept header into media-type ranges with q-values.
 * @param {string | null | undefined} acceptHeader
 * @returns {Array<{ type: string, q: number }>}
 */
export function parseAcceptHeader(acceptHeader) {
  if (!acceptHeader || typeof acceptHeader !== 'string') return [];
  const entries = [];
  for (const part of acceptHeader.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [rawType, ...params] = trimmed.split(';');
    const type = rawType.trim().toLowerCase();
    if (!type) continue;
    let q = 1;
    for (const param of params) {
      const [key, val] = param.split('=').map((s) => s.trim().toLowerCase());
      if (key === 'q' && val !== undefined) {
        const parsed = Number.parseFloat(val);
        if (!Number.isNaN(parsed)) q = Math.max(0, Math.min(1, parsed));
      }
    }
    entries.push({ type, q });
  }
  return entries;
}

/**
 * Determine whether a request prefers Markdown over HTML.
 *
 * Returns true when `Accept` explicitly includes `text/markdown` (or
 * `text/x-markdown`) with q > 0 and either does not include `text/html`
 * or gives `text/markdown` a q-value >= `text/html`.
 *
 * Standard browser headers (`text/html,application/xhtml+xml,...;q=0.9,* /*;q=0.8`)
 * and bare `* /*` return false so browsers always receive HTML.
 *
 * @param {Request | string | null | undefined} requestOrHeader
 * @returns {boolean}
 */
export function wantsMarkdown(requestOrHeader) {
  const header =
    typeof requestOrHeader === 'string'
      ? requestOrHeader
      : requestOrHeader?.headers?.get?.('accept') ?? '';
  const ranges = parseAcceptHeader(header);
  if (ranges.length === 0) return false;

  let mdQ = 0;
  let htmlQ = 0;
  for (const { type, q } of ranges) {
    if (type === 'text/markdown' || type === 'text/x-markdown') {
      if (q > mdQ) mdQ = q;
    } else if (type === 'text/html' || type === 'application/xhtml+xml') {
      if (q > htmlQ) htmlQ = q;
    }
  }
  return mdQ > 0 && mdQ >= htmlQ;
}

/**
 * Return a Response with `Accept` included in its `Vary` header.
 * Preserves existing status, body, and headers without duplicating `Accept`.
 *
 * @param {Response} response
 * @returns {Response}
 */
export function ensureVaryAccept(response) {
  const existing = response.headers.get('vary') || '';
  const tokens = existing
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.some((t) => t.toLowerCase() === 'accept')) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set('Vary', [...tokens, 'Accept'].join(', '));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Build a Markdown twin for the docs.jmeter.ai homepage (`/`).
 * Served for `GET /` with `Accept: text/markdown` and written to `dist/client/index.md`.
 *
 * @returns {string}
 */
export function buildHomepageMarkdown() {
  return [
    '---',
    'title: "Apache JMeter Documentation"',
    'description: "Modern Apache JMeter docs: user manual, API and CI/CD guides, distributed testing, interactive calculators, and LLM-friendly reference on docs.jmeter.ai."',
    `url: ${SITE_ORIGIN}/`,
    'source: docs.jmeter.ai',
    '---',
    '',
    '# Apache JMeter Documentation',
    '',
    'Community-maintained documentation for Apache JMeter with improved navigation, search, interactive calculators, error playbooks, and native AI agent interfaces.',
    '',
    '> Independent community resource (not affiliated with the Apache Software Foundation). For official documentation, visit https://jmeter.apache.org.',
    '',
    '## Quick Start Workflows',
    '',
    `- [I'm New to JMeter](${SITE_ORIGIN}/topics/jmeter-for-beginners/): First load test walkthrough from installation to HTML dashboard report.`,
    `- [Get Started](${SITE_ORIGIN}/getting-started/get-started/): Installation, configuration, and running JMeter in CLI mode.`,
    `- [Interactive Tools Hub](${SITE_ORIGIN}/tools/): Thread group calculator, JVM heap estimator, CLI command builder, regex extractor builder, JMX linter, and correlation sandbox.`,
    `- [Error Playbooks](${SITE_ORIGIN}/topics/errors/): 33 diagnostic playbooks for network, TLS, HTTP status, OOM, scripting, and distributed testing failures.`,
    `- [Components Reference](${SITE_ORIGIN}/components/): Individual pages for every JMeter sampler, controller, listener, timer, assertion, and processor.`,
    `- [Functions Reference](${SITE_ORIGIN}/functions/): Individual pages for every built-in JMeter \`\${__function()}\`.`,
    `- [User Manual](${SITE_ORIGIN}/user-manual/build-test-plan/): Building test plans, properties reference, best practices, distributed testing, and dashboard reporting.`,
    '',
    '## For AI Agents & Developers',
    '',
    `- [Developer Portal](${DEVELOPERS_URL}): Quickstart guides, keyless API access, rate limits, and hosted sandbox documentation.`,
    `- [OpenAPI 3.1 Specification](${OPENAPI_URL}): Machine-readable REST & MCP API specification.`,
    `- [API Catalog (RFC 9727)](${SITE_ORIGIN}/.well-known/api-catalog): Linkset index for automated API discovery.`,
    `- [MCP Server](${SITE_ORIGIN}/mcp/): Connect Claude Code, Cursor, or any MCP client to \`${SITE_ORIGIN}/api/mcp\` (16 tools, free, no API key).`,
    `- [Hosted Correlation Sandbox](${SITE_ORIGIN}/api/sandbox/health): Live stateless HTTP practice target for JMeter correlation debugging.`,
    `- [llms.txt](${LLMS_TXT_URL}): Curated documentation index for LLMs.`,
    `- [llms-full.txt](${SITE_ORIGIN}/llms-full.txt): Full documentation corpus in a single Markdown file.`,
    `- [Sitemap](${SITEMAP_URL}): Complete XML sitemap.`,
    '',
    '## Markdown Content Negotiation',
    '',
    'Send `Accept: text/markdown` to any documentation URL (including `/`) to receive clean Markdown instead of HTML, or append `index.md` to any page path.',
    '',
  ].join('\n');
}

/**
 * Build a Markdown 404 body for AI agents requesting `Accept: text/markdown`.
 *
 * @param {string} pathname
 * @returns {string}
 */
export function buildNotFoundMarkdown(pathname) {
  const safePath = String(pathname || '/').replace(/[\r\n]/g, '');
  return [
    '# 404 Not Found',
    '',
    `The requested path \`${safePath}\` does not exist on docs.jmeter.ai.`,
    '',
    '## Helpful Links',
    '',
    `- [Documentation Home](${SITE_ORIGIN}/): Browse Apache JMeter guides, references, and interactive tools.`,
    `- [llms.txt](${LLMS_TXT_URL}): Curated Markdown index of all JMeter documentation.`,
    `- [Sitemap](${SITEMAP_URL}): Complete list of all valid documentation URLs.`,
    `- [Developer Portal](${DEVELOPERS_URL}): API quickstart guides, MCP server setup, and sandbox.`,
    `- [OpenAPI Specification](${OPENAPI_URL}): Machine-readable API specification for \`/api/*\` endpoints.`,
    '',
    `Tip: You can also search all JMeter docs programmatically via the keyless MCP endpoint at \`${SITE_ORIGIN}/api/mcp\`.`,
    '',
  ].join('\n');
}

/**
 * Build an HTTP 200 Markdown Response for the homepage.
 *
 * @param {string} [body]
 * @returns {Response}
 */
export function buildHomepageMarkdownResponse(body = buildHomepageMarkdown()) {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': MARKDOWN_CONTENT_TYPE,
      Vary: 'Accept',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/**
 * Build an HTTP 404 Markdown Response for agents.
 *
 * @param {string} pathname
 * @returns {Response}
 */
export function buildNotFoundMarkdownResponse(pathname) {
  return new Response(buildNotFoundMarkdown(pathname), {
    status: 404,
    statusText: 'Not Found',
    headers: {
      'Content-Type': MARKDOWN_CONTENT_TYPE,
      Vary: 'Accept',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Build a structured JSON error Response for `/api/*` endpoints.
 * Includes `error` (string for backwards compatibility), `code`, `message`,
 * `hint` (resolution guidance), and `docs` (link to OpenAPI spec).
 *
 * @param {{
 *   status: number,
 *   code: string,
 *   message: string,
 *   hint: string,
 *   error?: string,
 *   docs?: string,
 *   headers?: Record<string, string>,
 * }} options
 * @returns {Response}
 */
export function buildApiErrorResponse({
  status,
  code,
  message,
  hint,
  error = message,
  docs = OPENAPI_URL,
  headers = {},
}) {
  return new Response(
    JSON.stringify(
      {
        error,
        code,
        message,
        hint,
        docs,
      },
      null,
      2,
    ),
    {
      status,
      headers: {
        'Content-Type': JSON_CONTENT_TYPE,
        'Cache-Control': 'no-store',
        ...headers,
      },
    },
  );
}

/**
 * Convert a non-JSON `/api/*` error response (e.g. HTML 404 or empty 405)
 * into a structured JSON error response.
 *
 * @param {Request} request
 * @param {Response} response
 * @returns {Response}
 */
export function normalizeApiErrorResponse(request, response) {
  const url = new URL(request.url);
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    return response;
  }

  if (response.status === 404) {
    return buildApiErrorResponse({
      status: 404,
      code: 'ENDPOINT_NOT_FOUND',
      error: `API endpoint not found: ${request.method} ${url.pathname}`,
      message: `No API endpoint matches ${request.method} ${url.pathname}.`,
      hint: `Inspect available endpoints in ${OPENAPI_URL} or visit ${DEVELOPERS_URL}.`,
    });
  }

  if (response.status === 405) {
    const allow = response.headers.get('allow');
    return buildApiErrorResponse({
      status: 405,
      code: 'METHOD_NOT_ALLOWED',
      error: `HTTP method ${request.method} is not allowed for ${url.pathname}.`,
      message: `The endpoint ${url.pathname} does not accept ${request.method} requests.`,
      hint: allow
        ? `Retry using one of the allowed methods (${allow}) or consult ${OPENAPI_URL}.`
        : `Check supported HTTP methods for ${url.pathname} in ${OPENAPI_URL}.`,
      headers: allow ? { Allow: allow } : {},
    });
  }

  return buildApiErrorResponse({
    status: response.status,
    code: response.status >= 500 ? 'INTERNAL_ERROR' : 'API_ERROR',
    error: `Request failed with HTTP ${response.status}.`,
    message: `The API request to ${url.pathname} failed with status ${response.status}.`,
    hint: `Check request parameters against ${OPENAPI_URL} or retry later if this is a transient server error.`,
  });
}
