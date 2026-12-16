import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASK_AI_FOOTER_URL,
  ASK_AI_HEADER_URL,
  FEATHER_WAND_ECOSYSTEM_URL,
  FEATHER_WAND_FREE_URL,
  FEATHER_WAND_INSTALL_UNIX,
  FEATHER_WAND_INSTALL_WIN,
  FEATHER_WAND_MCP_URL,
  FEATHER_WAND_QUICKSTART_URL,
  buildFeatherWandUrl,
  getFeatherWandCta,
  getRegisteredExactRoutes,
  normalizeDocPath,
} from '../../src/lib/feather-wand-cta.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.resolve(__dirname, '../../src/content/docs');

function docFileExists(routePath) {
  const rel = routePath.replace(/^\/|\/$/g, '');
  if (!rel) return false;
  return (
    fs.existsSync(path.join(DOCS_DIR, `${rel}.mdx`)) ||
    fs.existsSync(path.join(DOCS_DIR, rel, 'index.mdx'))
  );
}

describe('normalizeDocPath', () => {
  it('handles root, trailing slashes, query params, hashes, and uppercase', () => {
    expect(normalizeDocPath('/')).toBe('/');
    expect(normalizeDocPath('')).toBe('/');
    expect(normalizeDocPath(null)).toBe('/');
    expect(normalizeDocPath('/topics/correlation-dynamic-values/')).toBe(
      '/topics/correlation-dynamic-values',
    );
    expect(normalizeDocPath('Topics/Correlation-Dynamic-Values/?q=1#top')).toBe(
      '/topics/correlation-dynamic-values',
    );
  });
});

describe('buildFeatherWandUrl', () => {
  it('appends UTM parameters before any hash fragment', () => {
    const built = buildFeatherWandUrl(FEATHER_WAND_QUICKSTART_URL, {
      medium: 'doc_cta',
      content: 'correlation',
      hash: 'plugins-manager',
    });
    const parsed = new URL(built);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(FEATHER_WAND_QUICKSTART_URL);
    expect(parsed.searchParams.get('utm_source')).toBe('docs.jmeter.ai');
    expect(parsed.searchParams.get('utm_medium')).toBe('doc_cta');
    expect(parsed.searchParams.get('utm_campaign')).toBe('feather_wand');
    expect(parsed.searchParams.get('utm_content')).toBe('correlation');
    expect(parsed.hash).toBe('#plugins-manager');
    expect(built.indexOf('?')).toBeLessThan(built.indexOf('#plugins-manager'));
  });
});

describe('getFeatherWandCta contextual mappings', () => {
  it('maps correlation pages to the correlation variant', () => {
    for (const p of [
      '/topics/correlation-dynamic-values/',
      '/tools/correlation-sandbox/',
      '/tools/regex-tester/',
      '/components/json-extractor/',
      '/user-manual/regular-expressions/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('correlation');
      expect(cta.body).toContain('Extract this');
      expect(cta.body.toLowerCase()).toContain('no api key');
      expect(cta.ctaUrl).toContain('#plugins-manager');
    }
  });

  it('maps CSV parameterization pages to the parameterize variant', () => {
    for (const p of [
      '/topics/csv-data-set-config-guide/',
      '/topics/errors/csv-data-set-file-not-found-sharing/',
      '/components/csv-data-set-config/',
      '/functions/csvread/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('parameterize');
      expect(cta.body).toContain('Parameterize this');
      expect(cta.body.toLowerCase()).toContain('no api key');
    }
  });

  it('maps workload and calculator pages to the workload variant', () => {
    for (const p of [
      '/topics/thread-groups-workload-modeling/',
      '/tools/thread-calculator/',
      '/tools/cli-builder/',
      '/components/thread-group/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('workload');
      expect(cta.body).toContain('Workload Designer');
      expect(cta.body.toLowerCase()).toContain('no api key');
    }
  });

  it('maps linter, properties, and best practices pages to the jmx-lint variant', () => {
    for (const p of ['/tools/jmx-linter/', '/user-manual/best-practices/', '/user-manual/hints-and-tips/']) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('jmx-lint');
      expect(cta.body).toContain('Workload Preflight');
      expect(cta.body).toContain('@lint');
    }
  });

  it('maps JSR223 Groovy pages and Groovy error playbook to the groovy variant', () => {
    for (const p of [
      '/topics/jsr223-groovy-scripting-guide/',
      '/topics/errors/jsr223-groovy-script-errors/',
      '/tools/groovy-builder/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('groovy');
      expect(cta.body).toContain('JSR223');
    }
  });

  it('maps converters, quickstarts, and test plan builders to the plan-build variant', () => {
    for (const p of [
      '/tools/',
      '/tools/curl-to-jmx/',
      '/tools/openapi-to-jmx/',
      '/getting-started/get-started/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('plan-build');
      expect(cta.ctaUrl).toContain(FEATHER_WAND_FREE_URL);
    }
  });

  it('maps plugins, MCP, and comparison pages to the plugins-mcp variant', () => {
    for (const p of ['/topics/plugins-essentials/', '/mcp/', '/topics/jmeter-vs-k6/']) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('plugins-mcp');
      expect(cta.body).toContain('MCP server');
      expect(cta.body).toContain('Plugins Manager');
    }
  });

  it('maps CI/CD, Docker, programmatic, remote, and developer pages to the mcp-automation variant', () => {
    for (const p of [
      '/developers/',
      '/topics/ci-cd-load-testing/',
      '/topics/docker-kubernetes/',
      '/topics/programmatic-dsl-plans/',
      '/user-manual/build-programmatic-test-plan/',
      '/user-manual/remote-test/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('mcp-automation');
      expect(cta.body).toContain('MCP');
      expect(cta.body).toContain('25 free');

      const primary = new URL(cta.ctaUrl);
      expect(`${primary.origin}${primary.pathname}`).toBe(FEATHER_WAND_QUICKSTART_URL);
      expect(primary.hash).toBe('#one-command');
      expect(primary.searchParams.get('utm_content')).toBe('mcp-automation');

      const secondary = new URL(cta.secondaryUrl);
      expect(`${secondary.origin}${secondary.pathname}`).toBe(FEATHER_WAND_MCP_URL);
      expect(secondary.searchParams.get('utm_source')).toBe('docs.jmeter.ai');
      expect(secondary.searchParams.get('utm_content')).toBe('mcp-automation');
    }
  });

  it('returns Windows and Unix one-command installer snippets on every CTA', () => {
    const cta = getFeatherWandCta('/developers/');
    expect(cta).not.toBeNull();
    expect(cta.installCommands).toEqual({
      windows: FEATHER_WAND_INSTALL_WIN,
      unix: FEATHER_WAND_INSTALL_UNIX,
    });
  });

  it('maps error playbooks and troubleshooting pages to the error-playbooks variant', () => {
    for (const p of [
      '/topics/errors/',
      '/topics/errors/401-403-after-recording/',
      '/topics/errors/works-in-browser-fails-in-jmeter/',
      '/topics/errors/assertion-failed/',
      '/topics/troubleshooting/',
    ]) {
      const cta = getFeatherWandCta(p);
      expect(cta, p).not.toBeNull();
      expect(cta.id).toBe('error-playbooks');
      expect(cta.body).toContain('@fix');
      expect(cta.body).toContain('Make it pass');
      expect(cta.body).toContain('25 free');
    }
  });

  it('returns null for non-target routes', () => {
    for (const p of ['/', '/404/', '/legal/disclaimer/', '/legal/notice/', '/releases/5-6-3/']) {
      expect(getFeatherWandCta(p), p).toBeNull();
    }
  });

  it('supports custom medium attribution such as tool_cta', () => {
    const cta = getFeatherWandCta('/tools/thread-calculator/', { medium: 'tool_cta' });
    expect(cta).not.toBeNull();
    expect(new URL(cta.ctaUrl).searchParams.get('utm_medium')).toBe('tool_cta');
  });
});

describe('docs coverage and route integrity', () => {
  it('registers only existing documentation files in EXACT_CTA_ROUTES', () => {
    const routes = getRegisteredExactRoutes();
    expect(routes.length).toBeGreaterThan(30);
    for (const route of routes) {
      expect(docFileExists(route), `${route} should exist under src/content/docs`).toBe(true);
    }
  });

  it('covers every error playbook under src/content/docs/topics/errors/', () => {
    const errorFiles = fs
      .readdirSync(path.join(DOCS_DIR, 'topics/errors'))
      .filter((f) => f.endsWith('.mdx'));
    expect(errorFiles.length).toBeGreaterThan(20);
    for (const file of errorFiles) {
      const route =
        file === 'index.mdx' ? '/topics/errors/' : `/topics/errors/${file.replace(/\.mdx$/, '')}/`;
      const cta = getFeatherWandCta(route);
      expect(cta, `${route} should resolve to a CTA`).not.toBeNull();
    }
  });

  it('covers every tool page under src/content/docs/tools/', () => {
    const toolFiles = fs
      .readdirSync(path.join(DOCS_DIR, 'tools'))
      .filter((f) => f.endsWith('.mdx'));
    expect(toolFiles.length).toBeGreaterThan(10);
    for (const file of toolFiles) {
      const route = file === 'index.mdx' ? '/tools/' : `/tools/${file.replace(/\.mdx$/, '')}/`;
      const cta = getFeatherWandCta(route, { medium: 'tool_cta' });
      expect(cta, `${route} should resolve to a CTA`).not.toBeNull();
    }
  });
});

describe('Ask AI and footer CTA URLs', () => {
  it('exposes valid jmeter.ai URLs with UTM parameters', () => {
    for (const [urlString, expectedMedium] of [
      [ASK_AI_HEADER_URL, 'ask_ai_header'],
      [ASK_AI_FOOTER_URL, 'ask_ai_footer'],
      [FEATHER_WAND_ECOSYSTEM_URL, 'site_footer'],
    ]) {
      const parsed = new URL(urlString);
      expect(parsed.origin).toBe('https://jmeter.ai');
      expect(parsed.searchParams.get('utm_source')).toBe('docs.jmeter.ai');
      expect(parsed.searchParams.get('utm_medium')).toBe(expectedMedium);
      expect(parsed.searchParams.get('utm_campaign')).toBe('feather_wand');
    }
  });
});
