import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GET as getMcpStats } from '../../src/pages/api/mcp-stats.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

describe('OpenAPI specification (/openapi.json)', () => {
  const spec = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/openapi.json'), 'utf8'),
  );

  it('uses OpenAPI 3.1.0 with production server and info metadata', () => {
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBeTruthy();
    expect(spec.info.version).toBeTruthy();
    expect(spec.servers[0].url).toBe('https://docs.jmeter.ai');
  });

  it('documents all public API endpoints', () => {
    expect(spec.paths['/api/mcp']).toBeDefined();
    expect(spec.paths['/api/mcp'].get).toBeDefined();
    expect(spec.paths['/api/mcp'].post).toBeDefined();
    expect(spec.paths['/api/mcp-stats'].get).toBeDefined();
    expect(spec.paths['/api/chat-count'].get).toBeDefined();
    expect(spec.paths['/api/chat-count'].post).toBeDefined();
    expect(spec.paths['/api/share'].post).toBeDefined();
    expect(spec.paths['/api/sandbox/health'].get).toBeDefined();
  });

  it('defines the structured ApiError schema', () => {
    const errSchema = spec.components?.schemas?.ApiError;
    expect(errSchema).toBeDefined();
    expect(errSchema.required).toEqual(
      expect.arrayContaining(['error', 'code', 'message', 'hint', 'docs']),
    );
  });
});

describe('API catalog (/.well-known/api-catalog)', () => {
  const catalog = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/.well-known/api-catalog'), 'utf8'),
  );

  it('publishes an RFC 9727 linkset pointing to /openapi.json and /developers/', () => {
    expect(Array.isArray(catalog.linkset)).toBe(true);
    expect(catalog.linkset.length).toBeGreaterThanOrEqual(1);
    const first = catalog.linkset[0];
    expect(first['service-desc'][0].href).toBe('https://docs.jmeter.ai/openapi.json');
    expect(first['service-doc'].some((d) => d.href === 'https://docs.jmeter.ai/developers/')).toBe(true);
  });
});

describe('llms.txt and Developer Portal links', () => {
  it('llms.txt advertises /openapi.json, /.well-known/api-catalog, and /developers/', () => {
    const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    expect(llms).toContain('https://docs.jmeter.ai/openapi.json');
    expect(llms).toContain('https://docs.jmeter.ai/.well-known/api-catalog');
    expect(llms).toContain('https://docs.jmeter.ai/developers/');
  });

  it('developer portal MDX exists and covers API keys, docs, quickstart, and sandbox', () => {
    const mdx = fs.readFileSync(
      path.join(ROOT, 'src/content/docs/developers.mdx'),
      'utf8',
    );
    expect(mdx).toContain('/openapi.json');
    expect(mdx).toContain('API Keys');
    expect(mdx).toContain('Quickstart');
    expect(mdx).toContain('Sandbox');
  });
});

describe('/api/mcp-stats structured JSON error handling', () => {
  it('returns 400 structured JSON when days is out of range', async () => {
    const req = new Request('https://docs.jmeter.ai/api/mcp-stats?days=999');
    const res = await getMcpStats({ request: req });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.json();
    expect(body.code).toBe('INVALID_QUERY_PARAM');
    expect(body.hint).toContain('days=30');
    expect(body.docs).toBe('https://docs.jmeter.ai/openapi.json');
  });
});
