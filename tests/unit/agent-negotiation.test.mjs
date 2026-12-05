import { describe, it, expect, vi } from 'vitest';
import {
  wantsMarkdown,
  ensureVaryAccept,
  buildHomepageMarkdown,
  buildNotFoundMarkdown,
  buildApiErrorResponse,
  normalizeApiErrorResponse,
} from '../../src/lib/agent-negotiation.mjs';

// Mock @astrojs/cloudflare/handler before importing src/worker.ts
vi.mock('@astrojs/cloudflare/handler', () => ({
  handle: vi.fn(async () => new Response('<html>default</html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })),
}));

import { handleWorkerRequest } from '../../src/worker.ts';

describe('wantsMarkdown', () => {
  it('returns true for Accept: text/markdown', () => {
    expect(wantsMarkdown('text/markdown')).toBe(true);
    expect(wantsMarkdown('text/markdown; charset=utf-8')).toBe(true);
    expect(wantsMarkdown('text/markdown, text/plain;q=0.5')).toBe(true);
  });

  it('returns true when text/markdown has higher or equal q than text/html', () => {
    expect(wantsMarkdown('text/markdown;q=1.0, text/html;q=0.5')).toBe(true);
    expect(wantsMarkdown('text/markdown, text/html')).toBe(true);
  });

  it('returns false for standard browser Accept headers and wildcards', () => {
    expect(wantsMarkdown('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')).toBe(false);
    expect(wantsMarkdown('text/html')).toBe(false);
    expect(wantsMarkdown('*/*')).toBe(false);
    expect(wantsMarkdown('')).toBe(false);
    expect(wantsMarkdown(null)).toBe(false);
  });

  it('returns false when text/html is preferred over text/markdown', () => {
    expect(wantsMarkdown('text/html;q=0.9, text/markdown;q=0.5')).toBe(false);
    expect(wantsMarkdown('text/markdown;q=0')).toBe(false);
  });
});

describe('ensureVaryAccept', () => {
  it('adds Vary: Accept when absent', () => {
    const res = ensureVaryAccept(new Response('ok'));
    expect(res.headers.get('vary')).toBe('Accept');
  });

  it('appends Accept to an existing Vary header without duplicating', () => {
    const res = ensureVaryAccept(new Response('ok', { headers: { Vary: 'Accept-Encoding' } }));
    expect(res.headers.get('vary')).toBe('Accept-Encoding, Accept');

    const already = ensureVaryAccept(res);
    expect(already.headers.get('vary')).toBe('Accept-Encoding, Accept');
  });
});

describe('markdown builders', () => {
  it('buildHomepageMarkdown returns non-empty Markdown with key agent links', () => {
    const md = buildHomepageMarkdown();
    expect(md).toContain('# Apache JMeter Documentation');
    expect(md).toContain('https://docs.jmeter.ai/openapi.json');
    expect(md).toContain('https://docs.jmeter.ai/developers/');
    expect(md).toContain('https://docs.jmeter.ai/llms.txt');
    expect(md).toContain('https://docs.jmeter.ai/sitemap-index.xml');
  });

  it('buildNotFoundMarkdown explains the 404 and links to docs, sitemap, and llms.txt', () => {
    const md = buildNotFoundMarkdown('/does-not-exist');
    expect(md.length).toBeGreaterThanOrEqual(20);
    expect(md).toContain('# 404 Not Found');
    expect(md).toContain('/does-not-exist');
    expect(md).toContain('https://docs.jmeter.ai/llms.txt');
    expect(md).toContain('https://docs.jmeter.ai/sitemap-index.xml');
  });
});

describe('API JSON error helpers', () => {
  it('buildApiErrorResponse returns structured JSON with error, code, message, hint, docs', async () => {
    const res = buildApiErrorResponse({
      status: 400,
      code: 'BAD_INPUT',
      message: 'Invalid query.',
      hint: 'Pass days=30.',
    });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.json();
    expect(body).toEqual({
      error: 'Invalid query.',
      code: 'BAD_INPUT',
      message: 'Invalid query.',
      hint: 'Pass days=30.',
      docs: 'https://docs.jmeter.ai/openapi.json',
    });
  });

  it('normalizeApiErrorResponse converts HTML 404 and empty 405 into JSON errors', async () => {
    const req404 = new Request('https://docs.jmeter.ai/api/does-not-exist');
    const html404 = new Response('<html>404</html>', {
      status: 404,
      headers: { 'Content-Type': 'text/html' },
    });
    const res404 = normalizeApiErrorResponse(req404, html404);
    expect(res404.status).toBe(404);
    expect(res404.headers.get('content-type')).toContain('application/json');
    const body404 = await res404.json();
    expect(body404.code).toBe('ENDPOINT_NOT_FOUND');
    expect(body404.hint).toContain('openapi.json');

    const req405 = new Request('https://docs.jmeter.ai/api/share', { method: 'GET' });
    const empty405 = new Response(null, { status: 405, headers: { Allow: 'POST' } });
    const res405 = normalizeApiErrorResponse(req405, empty405);
    expect(res405.status).toBe(405);
    expect(res405.headers.get('allow')).toBe('POST');
    const body405 = await res405.json();
    expect(body405.code).toBe('METHOD_NOT_ALLOWED');
    expect(body405.hint).toContain('POST');
  });

  it('normalizeApiErrorResponse preserves already-JSON error responses', async () => {
    const req = new Request('https://docs.jmeter.ai/api/mcp', { method: 'DELETE' });
    const jsonRes = new Response(JSON.stringify({ code: 'CUSTOM', error: 'nope' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
    expect(normalizeApiErrorResponse(req, jsonRes)).toBe(jsonRes);
  });
});

describe('handleWorkerRequest', () => {
  const ctx = {};

  it('serves Markdown with Vary: Accept on GET / when Accept: text/markdown', async () => {
    const req = new Request('https://docs.jmeter.ai/', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await handleWorkerRequest(req, {}, ctx, async () => {
      throw new Error('should not invoke astroHandler for markdown homepage');
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/markdown');
    expect(res.headers.get('vary')).toBe('Accept');
    const text = await res.text();
    expect(text).toContain('# Apache JMeter Documentation');
  });

  it('serves HTML with Vary: Accept on GET / when Accept: text/html', async () => {
    const req = new Request('https://docs.jmeter.ai/', {
      headers: { Accept: 'text/html' },
    });
    const res = await handleWorkerRequest(req, {}, ctx, async () =>
      new Response('<!doctype html><html><body>Home</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('vary')).toBe('Accept');
    expect(await res.text()).toContain('Home');
  });

  it('returns 404 Markdown body for nonexistent path with Accept: text/markdown', async () => {
    const req = new Request('https://docs.jmeter.ai/__ora-404-probe-test', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await handleWorkerRequest(req, {}, ctx, async () =>
      new Response('<html>Not Found</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/markdown');
    expect(res.headers.get('vary')).toBe('Accept');
    const body = await res.text();
    expect(body.length).toBeGreaterThanOrEqual(20);
    expect(body).toContain('llms.txt');
  });

  it('preserves HTML 404 with Vary: Accept for browser requests', async () => {
    const req = new Request('https://docs.jmeter.ai/__ora-404-probe-test', {
      headers: { Accept: 'text/html' },
    });
    const res = await handleWorkerRequest(req, {}, ctx, async () =>
      new Response('<html>Starlight 404</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('vary')).toBe('Accept');
    expect(await res.text()).toContain('Starlight 404');
  });

  it('returns structured JSON 404 for unknown /api/* paths even if Accept is text/markdown', async () => {
    const req = new Request('https://docs.jmeter.ai/api/unknown-endpoint', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await handleWorkerRequest(req, {}, ctx, async () =>
      new Response('<html>404</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.json();
    expect(body.code).toBe('ENDPOINT_NOT_FOUND');
    expect(body.hint).toBeTruthy();
  });

  it('returns structured JSON 500 if astroHandler throws on an /api/* path', async () => {
    const req = new Request('https://docs.jmeter.ai/api/boom');
    const res = await handleWorkerRequest(req, {}, ctx, async () => {
      throw new Error('upstream boom');
    });
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.json();
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(body.message).toBe('upstream boom');
  });
});
