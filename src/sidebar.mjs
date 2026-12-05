/**
 * Canonical sidebar navigation, shared by astro.config.mjs and
 * scripts/generate-llms-full.mjs so the two never drift apart.
 *
 * Shape matches Starlight's sidebar config:
 *   - leaf:  { label, link }
 *   - group: { label, collapsed?, items: [...] }
 */

import referenceIndex from './lib/reference-index.json' with { type: 'json' };

/**
 * Build the "Components" (grouped by category) and "Functions" sidebar
 * groups from the generated reference index
 * (scripts/generate-reference-pages.mjs). Like llms-chunks.json and
 * doc-paths.json, reference-index.json is committed to the repo so a
 * fresh checkout doesn't need a build step before `astro dev` works;
 * re-running the generator refreshes it after an upstream sync.
 */
function buildReferenceGroups(entries) {
  const components = entries.filter((e) => e.kind === 'component');
  const functions = entries.filter((e) => e.kind === 'function');

  const byCategory = new Map();
  for (const c of components) {
    if (!byCategory.has(c.category)) byCategory.set(c.category, []);
    byCategory.get(c.category).push(c);
  }

  // Sidebar links follow this file's existing convention (no trailing
  // slash); reference-index.json paths keep the trailing slash for MCP
  // and llms.txt consumers, so strip it here.
  const noTrailingSlash = (link) => link.replace(/\/$/, '');

  const componentGroup = {
    label: 'Components',
    collapsed: true,
    items: [
      // Trailing slash avoids an ID collision in docs-graph-data.mjs, whose
      // page-node IDs (from the link path) would otherwise equal this
      // group's own ID ("components") for both label-derived IDs.
      { label: 'All Components', link: '/components/' },
      ...[...byCategory.entries()].map(([category, items]) => ({
        label: category,
        collapsed: true,
        items: items.map((c) => ({ label: c.name, link: noTrailingSlash(c.path) })),
      })),
    ],
  };

  const functionGroup = {
    label: 'Functions',
    collapsed: true,
    items: [
      { label: 'All Functions', link: '/functions/' },
      ...functions.map((f) => ({ label: f.name, link: noTrailingSlash(f.path) })),
    ],
  };

  return [componentGroup, functionGroup];
}

const [componentsGroup, functionsGroup] = buildReferenceGroups(referenceIndex);

export const sidebar = [
  {
    label: 'Overview',
    link: '/',
  },
  {
    label: 'Getting Started',
    items: [
      {
        label: 'Docs MCP',
        link: '/mcp',
        attrs: {
          class: 'docs-mcp-link',
          'data-description': 'Connect your AI agent',
          'aria-label': 'Docs MCP — Connect your AI agent',
        },
      },
      { label: 'Developer Portal', link: '/developers' },
      { label: 'Get Started', link: '/getting-started/get-started' },
    ],
  },
  {
    label: 'Error Playbooks',
    collapsed: false,
    items: [
      { label: 'Error Playbooks Index', link: '/topics/errors' },
      {
        label: 'Network & TLS',
        collapsed: true,
        items: [
          { label: 'ConnectException', link: '/topics/errors/connect-exception' },
          { label: 'SocketTimeoutException', link: '/topics/errors/socket-timeout-exception' },
          { label: 'NoHttpResponseException', link: '/topics/errors/no-http-response-exception' },
          { label: 'Premature EOF / Connection Aborted', link: '/topics/errors/premature-eof-connection-abort' },
          { label: 'UnknownHostException', link: '/topics/errors/unknown-host-exception' },
          { label: 'BindException / Port Exhaustion', link: '/topics/errors/bind-exception-address-in-use' },
          { label: 'SSLHandshakeException', link: '/topics/errors/ssl-handshake-exception' },
          { label: 'SSLPeerUnverifiedException', link: '/topics/errors/ssl-peer-unverified' },
          { label: 'Socket closed / reset', link: '/topics/errors/socket-closed-connection-reset' },
          { label: 'Non HTTP response code', link: '/topics/errors/non-http-response-code' },
        ],
      },
      {
        label: 'HTTP Status Codes',
        collapsed: true,
        items: [
          { label: 'HTTP 401/403 after recording', link: '/topics/errors/401-403-after-recording' },
          { label: 'Works in Browser, Fails in JMeter', link: '/topics/errors/works-in-browser-fails-in-jmeter' },
          { label: 'HTTP 400 / 415 Bad Request', link: '/topics/errors/http-415-400-bad-request' },
          { label: 'HTTP 429 & WAF Rate Limits', link: '/topics/errors/http-429-rate-limited' },
          { label: 'HTTP 500 / 502 / 503 / 504', link: '/topics/errors/http-502-503-504' },
          { label: 'HTTP 407 Proxy Authentication', link: '/topics/errors/http-407-proxy-authentication' },
        ],
      },
      {
        label: 'Memory, CPU & Startup',
        collapsed: true,
        items: [
          { label: 'OutOfMemoryError heap', link: '/topics/errors/out-of-memory-heap' },
          { label: 'OOM: Native Thread Limit', link: '/topics/errors/outofmemory-unable-to-create-native-thread' },
          { label: 'OOM: Metaspace & GC', link: '/topics/errors/metaspace-gc-overhead-limit' },
          { label: 'Too Many Open Files (ulimit)', link: '/topics/errors/too-many-open-files-ulimit' },
          { label: 'Throughput stuck', link: '/topics/errors/throughput-stuck' },
          { label: 'Freezing, CPU & CLI Hangs', link: '/topics/errors/jmeter-freeze-high-cpu-hanging' },
          { label: "JMeter Won't Start / Crash on Launch", link: '/topics/errors/jmeter-wont-start-crash-on-launch' },
          { label: 'Test Stops Early / Unexpectedly', link: '/topics/errors/test-stops-early-unexpectedly' },
        ],
      },
      {
        label: 'Scripting & Data',
        collapsed: true,
        items: [
          { label: 'JSR223 Groovy Script Errors', link: '/topics/errors/jsr223-groovy-script-errors' },
          { label: 'ClassNotFound & Missing JARs', link: '/topics/errors/class-not-found-noclassdeffound' },
          { label: "JMX Won't Load / Corrupt Plan", link: '/topics/errors/jmx-wont-load-corrupt-plan' },
          { label: 'Extractor Default Value (NOT_FOUND)', link: '/topics/errors/extractor-not-found-default-value' },
          { label: 'CSV Data Set & Sharing Issues', link: '/topics/errors/csv-data-set-file-not-found-sharing' },
          { label: 'Assertion Failed', link: '/topics/errors/assertion-failed' },
        ],
      },
      {
        label: 'Distributed, DB & Reporting',
        collapsed: true,
        items: [
          { label: 'Distributed RMI Errors', link: '/topics/errors/rmi-connection-refused-remote-testing' },
          { label: 'JDBC Connection Pool Errors', link: '/topics/errors/jdbc-connection-pool-errors' },
          { label: 'GUI works, CLI fails', link: '/topics/errors/gui-works-cli-fails' },
          { label: 'HTML Dashboard Errors', link: '/topics/errors/html-dashboard-generation-errors' },
        ],
      },
    ],
  },
  {
    label: 'Interactive Tools',
    collapsed: true,
    items: [
      { label: 'Tools Hub', link: '/tools' },
      { label: 'Correlation Sandbox', link: '/tools/correlation-sandbox' },
      { label: 'cURL & HAR to JMX', link: '/tools/curl-to-jmx' },
      { label: 'OpenAPI to JMX', link: '/tools/openapi-to-jmx' },
      { label: 'JMX Linter & Health Analyzer', link: '/tools/jmx-linter' },
      { label: 'Groovy Script Builder', link: '/tools/groovy-builder' },
      { label: 'Thread Calculator', link: '/tools/thread-calculator' },
      { label: 'Heap Estimator', link: '/tools/heap-estimator' },
      { label: 'CLI Command Builder', link: '/tools/cli-builder' },
      { label: 'Distributed Testing Planner', link: '/tools/distributed-planner' },
      { label: 'Linux OS & Kernel Tuning', link: '/tools/os-tuning' },
      { label: 'Coordinated Omission', link: '/tools/coordinated-omission' },
      { label: 'Properties Cheat Sheet', link: '/tools/properties-cheatsheet' },
      { label: 'Regex Extractor Builder', link: '/tools/regex-tester' },
    ],
  },
  componentsGroup,
  functionsGroup,

  {
    label: 'Topic Guides',
    collapsed: true,
    items: [
      { label: 'JMeter for Beginners', link: '/topics/jmeter-for-beginners' },
      { label: 'API Load Testing', link: '/topics/api-load-testing' },
      { label: 'JWT / OAuth / SSO', link: '/topics/jwt-oauth-sso' },
      { label: 'Mutual TLS (mTLS) & Client Certs', link: '/topics/client-certificates-mtls-keystore' },
      { label: 'Correlation & Dynamic Values', link: '/topics/correlation-dynamic-values' },
      { label: 'HTTP Recorder', link: '/topics/http-recorder' },
      { label: 'Functions & Variables', link: '/topics/functions-and-variables' },
      { label: 'CSV Data Set & Parameterization', link: '/topics/csv-data-set-config-guide' },
      { label: 'JSR223 Groovy Scripting', link: '/topics/jsr223-groovy-scripting-guide' },
      { label: 'Assertions & SLA Validation', link: '/topics/jmeter-assertions-guide' },
      { label: 'Logic Controllers & Flow Control', link: '/topics/logic-controllers-flow-control' },
      { label: 'Timers, Think Time & Pacing', link: '/topics/timers-pacing-throughput-modeling' },
      { label: 'Thread Groups & Workload Modeling', link: '/topics/thread-groups-workload-modeling' },
      { label: 'JDBC Database Load Testing', link: '/topics/jdbc-database-load-testing' },
      { label: 'JVM & OS Performance Tuning', link: '/topics/jmeter-performance-tuning-guide' },
      { label: 'Plugins Essentials', link: '/topics/plugins-essentials' },
      { label: 'WebSocket Load Testing', link: '/topics/websocket-load-testing' },
      { label: 'gRPC / Kafka / MQTT', link: '/topics/grpc-kafka-mqtt' },
      { label: 'Grafana / Influx / Backend Listener', link: '/topics/grafana-influx-backend-listener' },
      { label: 'APDEX / SLOs / Percentiles', link: '/topics/apdex-slo-percentiles' },
      { label: 'HTML Dashboard & APDEX Customization', link: '/topics/html-dashboard-report-customization' },
      { label: 'Docker / Kubernetes', link: '/topics/docker-kubernetes' },
      { label: 'CI/CD Load Testing', link: '/topics/ci-cd-load-testing' },
      { label: 'Distributed Testing', link: '/topics/distributed-testing' },
      { label: 'Programmatic / DSL Plans', link: '/topics/programmatic-dsl-plans' },
      { label: 'Troubleshooting', link: '/topics/troubleshooting' },
      { label: 'Interview Questions', link: '/topics/interview-questions' },
      {
        label: 'JMeter vs Alternatives',
        collapsed: true,
        items: [
          { label: 'Tool Comparison Hub', link: '/topics/jmeter-vs-alternatives' },
          { label: 'JMeter vs k6', link: '/topics/jmeter-vs-k6' },
          { label: 'JMeter vs Locust', link: '/topics/jmeter-vs-locust' },
          { label: 'JMeter vs Gatling', link: '/topics/jmeter-vs-gatling' },
          { label: 'JMeter vs LoadRunner / NeoLoad', link: '/topics/jmeter-vs-enterprise' },
          { label: 'GUI vs Code-First', link: '/topics/gui-vs-code-first' },
        ],
      },
    ],
  },
  {
    label: 'User Manual',
    collapsed: true,
    items: [
      { label: 'Building a Test Plan', link: '/user-manual/build-test-plan' },
      { label: 'Elements of a Test Plan', link: '/user-manual/test-plan' },
      { label: 'Building a Web Test Plan', link: '/user-manual/build-web-test-plan' },
      { label: 'Advanced Web Test Plan', link: '/user-manual/build-adv-web-test-plan' },
      { label: 'Database Test Plan', link: '/user-manual/build-db-test-plan' },
      { label: 'FTP Test Plan', link: '/user-manual/build-ftp-test-plan' },
      { label: 'LDAP Test Plan', link: '/user-manual/build-ldap-test-plan' },
      { label: 'Extended LDAP Test Plan', link: '/user-manual/build-ldapext-test-plan' },
      { label: 'Webservice Test Plan', link: '/user-manual/build-ws-test-plan' },
      { label: 'JMS Point-to-Point', link: '/user-manual/build-jms-point-to-point-test-plan' },
      { label: 'JMS Topic Test Plan', link: '/user-manual/build-jms-topic-test-plan' },
      { label: 'Programmatic Test Plan', link: '/user-manual/build-programmatic-test-plan' },
      { label: 'Listeners', link: '/user-manual/listeners' },
      { label: 'Remote Testing', link: '/user-manual/remote-test' },
      { label: 'Dashboard Report', link: '/user-manual/generating-dashboard' },
      { label: 'Real-time Results', link: '/user-manual/realtime-results' },
      { label: 'Best Practices', link: '/user-manual/best-practices' },
      { label: 'Boss', link: '/user-manual/boss' },
      { label: 'cURL', link: '/user-manual/curl' },
      { label: 'Hints and Tips', link: '/user-manual/hints-and-tips' },
      { label: 'Glossary', link: '/user-manual/glossary' },
      { label: 'Regular Expressions', link: '/user-manual/regular-expressions' },
      { label: 'Functions and Variables', link: '/user-manual/functions' },
      { label: 'Properties Reference', link: '/user-manual/properties-reference' },
      { label: 'Component Reference', link: '/user-manual/component-reference' },
    ],
  },
  {
    label: 'Extending JMeter',
    items: [
      { label: 'Extending JMeter', link: '/extending/extending-jmeter' },
      { label: 'Dashboard Generator', link: '/extending/devguide-dashboard' },
    ],
  },
  {
    label: 'Reference',
    items: [
      { label: 'Release Notes', link: '/releases' },
      { label: 'Changes', link: '/user-manual/changes' },
      { label: 'Changes History', link: '/user-manual/changes-history' },
      { label: 'History & Future', link: '/user-manual/history-future' },
      { label: 'Building JMeter', link: '/reference/building' },
      { label: 'Creating Templates', link: '/reference/creating-templates' },
      { label: 'Download JMeter', link: '/reference/download-jmeter' },
      { label: 'Security', link: '/reference/security' },
      { label: 'Issue Tracking', link: '/reference/issues' },
      { label: 'Mailing Lists', link: '/reference/mail' },
    ],
  },
  {
    label: 'Legal',
    items: [
      { label: 'Disclaimer', link: '/legal/disclaimer' },
      { label: 'NOTICE', link: '/legal/notice' },
    ],
  },
];

/** Flatten the sidebar into an ordered list of leaf entries: { label, link }. */
export function flattenSidebar(items = sidebar) {
  const out = [];
  for (const entry of items) {
    if (entry.link) {
      out.push({ label: entry.label, link: entry.link });
    } else if (entry.items) {
      out.push(...flattenSidebar(entry.items));
    }
  }
  return out;
}
