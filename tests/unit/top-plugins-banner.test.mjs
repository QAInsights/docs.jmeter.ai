import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const banner = fs.readFileSync(
  path.join(ROOT, 'src/components/TopPluginsBanner.astro'),
  'utf8',
);
const header = fs.readFileSync(
  path.join(ROOT, 'src/components/CustomHeader.astro'),
  'utf8',
);

describe('Top 10 JMeter Plugins announcement banner', () => {
  it('links to the ranking page with docs.jmeter.ai attribution', () => {
    expect(banner).toContain(
      'https://plugins.jmeter.ai/top-jmeter-plugins-2026/?utm_source=docs.jmeter.ai&utm_medium=banner&utm_campaign=top-plugins-2026',
    );
    expect(header).toContain('<TopPluginsBanner />');
  });

  it('provides an accessible dismiss control and persists dismissal until expiry', () => {
    expect(banner).toContain('aria-label="Dismiss announcement"');
    expect(banner).toContain('jmai-banner-top-plugins-2026');
    expect(banner).toContain('2027-02-01T00:00:00Z');
    expect(banner).toContain('role="region" aria-label="Announcement"');
    expect(banner).toContain('--sl-nav-height');
  });
});
