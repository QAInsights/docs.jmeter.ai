/**
 * Contextual Feather Wand CTA resolver for docs.jmeter.ai.
 *
 * Maps documentation pages, interactive tools, error playbooks, and Ask AI /
 * footer surfaces to Feather Wand's zero-API-key and Free workflows.
 */

export const FEATHER_WAND_QUICKSTART_URL = 'https://jmeter.ai/quickstart/';
export const FEATHER_WAND_FREE_URL = 'https://jmeter.ai/feather-wand-free/';
export const FEATHER_WAND_MCP_URL = 'https://jmeter.ai/jmeter-mcp-server/';
export const FEATHER_WAND_INSTALL_WIN = 'irm https://jmeter.ai/install.ps1 | iex';
export const FEATHER_WAND_INSTALL_UNIX = 'curl -fsSL https://jmeter.ai/install.sh | sh';
export const FEATHER_WAND_INSTALL_HINT =
  'Or install via Plugins Manager → search "Feather Wand" · JMeter 5.6.3+ on Java 17+';

/**
 * Append consistent UTM attribution parameters before any hash fragment.
 * @param {string} baseUrl
 * @param {{ medium?: string, content?: string, hash?: string }} [opts]
 * @returns {string}
 */
export function buildFeatherWandUrl(baseUrl, { medium, content, hash } = {}) {
  const url = new URL(baseUrl);
  url.searchParams.set('utm_source', 'docs.jmeter.ai');
  if (medium) url.searchParams.set('utm_medium', medium);
  url.searchParams.set('utm_campaign', 'feather_wand');
  if (content) url.searchParams.set('utm_content', content);
  if (hash) {
    url.hash = hash.startsWith('#') ? hash : `#${hash}`;
  }
  return url.toString();
}

export const ASK_AI_HEADER_URL = buildFeatherWandUrl(FEATHER_WAND_FREE_URL, {
  medium: 'ask_ai_header',
  content: 'ask_ai_drawer',
});

export const ASK_AI_FOOTER_URL = buildFeatherWandUrl(FEATHER_WAND_FREE_URL, {
  medium: 'ask_ai_footer',
  content: 'ask_ai_drawer',
});

export const FEATHER_WAND_ECOSYSTEM_URL = buildFeatherWandUrl(FEATHER_WAND_FREE_URL, {
  medium: 'site_footer',
  content: 'ecosystem',
});

/**
 * Normalize a pathname for deterministic route matching.
 * Strips query/hash, enforces a leading slash, trims trailing slashes (except '/'),
 * and lowercases.
 * @param {string | undefined | null} pathname
 * @returns {string}
 */
export function normalizeDocPath(pathname) {
  const raw = String(pathname || '').trim();
  if (!raw) return '/';
  const withoutHash = raw.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0].trim();
  if (!withoutQuery || withoutQuery === '/') return '/';
  const withLeading = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  const normalized = withLeading.replace(/\/+$/, '').toLowerCase();
  return normalized || '/';
}

/**
 * @typedef {{
 *   id: string,
 *   badge: string,
 *   heading: string,
 *   body: string,
 *   ctaLabel: string,
 *   ctaTarget: 'quickstart' | 'free' | 'mcp',
 *   ctaHash?: string,
 *   secondaryLabel: string,
 *   secondaryTarget: 'quickstart' | 'free' | 'mcp',
 *   secondaryHash?: string,
 * }} CtaVariant
 */

/** @type {Record<string, CtaVariant>} */
const CTA_VARIANTS = {
  correlation: {
    id: 'correlation',
    badge: 'No API key required',
    heading: 'Skip manual regex: correlate values inside JMeter',
    body: 'Highlight any dynamic value in View Results Tree, right-click → Extract this (Feather Wand). It generates and tests JSON, CSS, boundary, and regex extractors locally with no API key — or run Correlation Studio to detect dynamic values automatically.',
    ctaLabel: 'Install Feather Wand',
    ctaTarget: 'quickstart',
    ctaHash: 'plugins-manager',
    secondaryLabel: 'Try 25 free AI messages/month',
    secondaryTarget: 'free',
  },
  parameterize: {
    id: 'parameterize',
    badge: 'Local · No API key',
    heading: 'Parameterize hard-coded values inside JMeter',
    body: 'Right-click a sampler, controller, or Thread Group and choose Parameterize this (Feather Wand) to turn hard-coded values into CSV variables with preview and undo — runs locally with no API key required.',
    ctaLabel: 'Install Feather Wand',
    ctaTarget: 'quickstart',
    ctaHash: 'plugins-manager',
    secondaryLabel: 'Try 25 free AI messages/month',
    secondaryTarget: 'free',
  },
  workload: {
    id: 'workload',
    badge: 'Local · No API key',
    heading: 'Design and apply this workload inside JMeter',
    body: 'Feather Wand includes a built-in Workload Designer that models load, step, spike, and endurance shapes from target RPS or users, estimates generator needs, applies Thread Group properties, and copies a ready CLI command — all locally with no API key.',
    ctaLabel: 'Install Feather Wand',
    ctaTarget: 'quickstart',
    ctaHash: 'plugins-manager',
    secondaryLabel: 'Try 25 free AI messages/month',
    secondaryTarget: 'free',
  },
  'jmx-lint': {
    id: 'jmx-lint',
    badge: 'Free · MIT open source',
    heading: 'Preflight and lint your live test plan in JMeter',
    body: 'Run Feather Wand Workload Preflight (no API key) to catch heavy listeners, risky CSV EOF settings, and inherited timers directly in the JMeter tree — or ask @lint and @optimize in Feather Wand Free (25 free messages/month, no API key).',
    ctaLabel: 'Try Feather Wand Free',
    ctaTarget: 'free',
    secondaryLabel: 'Install via Plugins Manager',
    secondaryTarget: 'quickstart',
    secondaryHash: 'plugins-manager',
  },
  groovy: {
    id: 'groovy',
    badge: '25 free AI messages/month',
    heading: 'Write and refactor JSR223 Groovy scripts inside JMeter',
    body: 'Right-click inside JMeter\u2019s JSR223 editor to refactor, format, or inject functions with Feather Wand — or start with 25 free AI chat messages/month (no API key) using your open test plan as context.',
    ctaLabel: 'Try Feather Wand Free',
    ctaTarget: 'free',
    secondaryLabel: 'Install via Plugins Manager',
    secondaryTarget: 'quickstart',
    secondaryHash: 'plugins-manager',
  },
  'plan-build': {
    id: 'plan-build',
    badge: '25 free AI messages/month',
    heading: 'Build and review test plans with AI inside JMeter',
    body: 'Feather Wand brings plan-aware AI directly into the Apache JMeter GUI. Start with 25 free chat messages/month (no API key required), or connect Claude, OpenAI, Gemini, Ollama, or ChatGPT/Codex so Agent Mode can edit your live tree.',
    ctaLabel: 'Try Feather Wand Free',
    ctaTarget: 'free',
    secondaryLabel: 'Install via Plugins Manager',
    secondaryTarget: 'quickstart',
    secondaryHash: 'plugins-manager',
  },
  'plugins-mcp': {
    id: 'plugins-mcp',
    badge: 'Free · MIT open source',
    heading: 'Add an AI agent & live MCP server directly to JMeter',
    body: 'Install Feather Wand from JMeter Plugins Manager for 25 free AI chat messages/month (no API key), offline Extract this, Parameterize this, and Workload Designer, plus a built-in live-GUI MCP server for Claude Code, Cursor, and Codex.',
    ctaLabel: 'Install Feather Wand',
    ctaTarget: 'quickstart',
    ctaHash: 'plugins-manager',
    secondaryLabel: 'Try Feather Wand Free',
    secondaryTarget: 'free',
  },
  'mcp-automation': {
    id: 'mcp-automation',
    badge: 'Built-in MCP · No API key',
    heading: 'Automate JMeter from Claude Code, Cursor, or Codex via MCP',
    body: 'Feather Wand ships with a built-in live-GUI MCP server (http://127.0.0.1:7397/mcp) exposing 21 test-plan editing, correlation, and smoke-run tools to your coding agent — plus 25 free AI messages/month inside JMeter with no API key.',
    ctaLabel: 'Install Feather Wand',
    ctaTarget: 'quickstart',
    ctaHash: 'one-command',
    secondaryLabel: 'Explore MCP Server',
    secondaryTarget: 'mcp',
  },
  'error-playbooks': {
    id: 'error-playbooks',
    badge: '25 free AI messages/month',
    heading: 'Debug and repair failing JMeter plans inside JMeter',
    body: 'Ask Feather Wand Free about your failing sampler or jmeter.log (25 free messages/month, no API key), or connect a provider to run Make it pass (@fix) — repairing failures in guarded rounds verified by real JMeter runs.',
    ctaLabel: 'Try Feather Wand Free',
    ctaTarget: 'free',
    secondaryLabel: 'Install via Plugins Manager',
    secondaryTarget: 'quickstart',
    secondaryHash: 'plugins-manager',
  },
};

/** @type {Record<string, readonly string[]>} */
const VARIANT_EXACT_PATHS = {
  correlation: [
    '/topics/correlation-dynamic-values',
    '/topics/jwt-oauth-sso',
    '/topics/http-recorder',
    '/tools/correlation-sandbox',
    '/tools/regex-tester',
    '/components/regular-expression-extractor',
    '/components/json-extractor',
    '/components/json-jmespath-extractor',
    '/components/css-selector-extractor',
    '/components/boundary-extractor',
    '/components/xpath-extractor',
    '/components/xpath2-extractor',
    '/components/http-s-test-script-recorder',
    '/components/view-results-tree',
    '/user-manual/regular-expressions',
  ],
  parameterize: [
    '/topics/csv-data-set-config-guide',
    '/topics/errors/csv-data-set-file-not-found-sharing',
    '/components/csv-data-set-config',
    '/components/user-parameters',
    '/components/user-defined-variables',
    '/functions/csvread',
  ],
  workload: [
    '/topics/thread-groups-workload-modeling',
    '/topics/timers-pacing-throughput-modeling',
    '/topics/distributed-testing',
    '/topics/jmeter-performance-tuning-guide',
    '/tools/thread-calculator',
    '/tools/cli-builder',
    '/tools/distributed-planner',
    '/tools/heap-estimator',
    '/tools/coordinated-omission',
    '/tools/os-tuning',
    '/components/thread-group',
    '/components/open-model-thread-group',
    '/components/constant-throughput-timer',
    '/components/precise-throughput-timer',
  ],
  'jmx-lint': [
    '/tools/jmx-linter',
    '/tools/properties-cheatsheet',
    '/user-manual/best-practices',
    '/user-manual/hints-and-tips',
    '/topics/jmeter-assertions-guide',
    '/topics/logic-controllers-flow-control',
  ],
  groovy: [
    '/topics/jsr223-groovy-scripting-guide',
    '/topics/errors/jsr223-groovy-script-errors',
    '/tools/groovy-builder',
    '/components/jsr223-sampler',
    '/components/jsr223-preprocessor',
    '/components/jsr223-postprocessor',
    '/components/jsr223-assertion',
    '/components/jsr223-timer',
    '/components/jsr223-listener',
    '/functions/groovy',
  ],
  'plan-build': [
    '/tools',
    '/tools/curl-to-jmx',
    '/tools/openapi-to-jmx',
    '/topics/api-load-testing',
    '/topics/jmeter-for-beginners',
    '/getting-started/get-started',
    '/user-manual/build-test-plan',
    '/user-manual/build-web-test-plan',
    '/user-manual/build-adv-web-test-plan',
    '/user-manual/curl',
  ],
  'plugins-mcp': [
    '/topics/plugins-essentials',
    '/mcp',
    '/topics/gui-vs-code-first',
    '/topics/jmeter-vs-alternatives',
    '/topics/jmeter-vs-k6',
    '/topics/jmeter-vs-gatling',
    '/topics/jmeter-vs-locust',
    '/topics/jmeter-vs-enterprise',
  ],
  'mcp-automation': [
    '/developers',
    '/topics/ci-cd-load-testing',
    '/topics/docker-kubernetes',
    '/topics/programmatic-dsl-plans',
    '/user-manual/build-programmatic-test-plan',
    '/user-manual/remote-test',
  ],
  'error-playbooks': [
    '/topics/troubleshooting',
    '/components/response-assertion',
    '/components/json-assertion',
  ],
};

/** @type {Map<string, string>} */
export const EXACT_CTA_ROUTES = new Map(
  Object.entries(VARIANT_EXACT_PATHS).flatMap(([variantId, paths]) =>
    paths.map((route) => [route, variantId]),
  ),
);

/**
 * Return all registered exact paths (without trailing slashes).
 * @returns {string[]}
 */
export function getRegisteredExactRoutes() {
  return [...EXACT_CTA_ROUTES.keys()];
}

function resolveVariantId(normalizedPath) {
  if (
    normalizedPath === '/' ||
    normalizedPath === '/404' ||
    normalizedPath.startsWith('/legal/') ||
    normalizedPath === '/legal' ||
    normalizedPath.startsWith('/releases/') ||
    normalizedPath === '/releases' ||
    normalizedPath.startsWith('/reference/') ||
    normalizedPath === '/reference'
  ) {
    return null;
  }

  const exactMatch = EXACT_CTA_ROUTES.get(normalizedPath);
  if (exactMatch) return exactMatch;

  if (normalizedPath === '/topics/errors' || normalizedPath.startsWith('/topics/errors/')) {
    return 'error-playbooks';
  }

  return null;
}

function targetUrl(target, hash, medium, content) {
  const base =
    target === 'free'
      ? FEATHER_WAND_FREE_URL
      : target === 'mcp'
        ? FEATHER_WAND_MCP_URL
        : FEATHER_WAND_QUICKSTART_URL;
  return buildFeatherWandUrl(base, { medium, content, hash });
}

/**
 * Resolve contextual Feather Wand CTA metadata for a documentation/tool path.
 * Returns null when the path does not have a mapped CTA.
 *
 * @param {string | undefined | null} pathname
 * @param {{ medium?: string }} [options]
 * @returns {{
 *   id: string,
 *   badge: string,
 *   heading: string,
 *   body: string,
 *   ctaLabel: string,
 *   ctaUrl: string,
 *   secondaryLabel: string,
 *   secondaryUrl: string,
 *   installHint: string,
 *   installCommands: { windows: string, unix: string },
 * } | null}
 */
export function getFeatherWandCta(pathname, { medium = 'doc_cta' } = {}) {
  const normalizedPath = normalizeDocPath(pathname);
  const variantId = resolveVariantId(normalizedPath);
  if (!variantId) return null;

  const variant = CTA_VARIANTS[variantId];
  if (!variant) return null;

  return {
    id: variant.id,
    badge: variant.badge,
    heading: variant.heading,
    body: variant.body,
    ctaLabel: variant.ctaLabel,
    ctaUrl: targetUrl(variant.ctaTarget, variant.ctaHash, medium, variant.id),
    secondaryLabel: variant.secondaryLabel,
    secondaryUrl: targetUrl(variant.secondaryTarget, variant.secondaryHash, medium, variant.id),
    installHint: FEATHER_WAND_INSTALL_HINT,
    installCommands: {
      windows: FEATHER_WAND_INSTALL_WIN,
      unix: FEATHER_WAND_INSTALL_UNIX,
    },
  };
}
