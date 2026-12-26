import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findNoindexPaths, hasNoindexFrontmatter } from '../../src/lib/noindex-pages.mjs';

const page = (robots) => `---
title: "Example"
head:
  - tag: meta
    attrs:
      name: robots
      content: "${robots}"
---

Body
`;

describe('hasNoindexFrontmatter', () => {
  it('detects a robots noindex tag', () => {
    expect(hasNoindexFrontmatter(page('noindex, follow'))).toBe(true);
    expect(hasNoindexFrontmatter(page('noindex, follow').replace(/\n/g, '\r\n'))).toBe(true);
  });

  it('ignores indexable pages and noindex mentioned in the body', () => {
    expect(hasNoindexFrontmatter(page('index, follow'))).toBe(false);
    expect(hasNoindexFrontmatter(`---\ntitle: "Example"\n---\n\n${page('noindex')}`)).toBe(false);
  });
});

describe('findNoindexPaths', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noindex-'));
    fs.mkdirSync(path.join(dir, 'components'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('returns the pathnames of noindexed pages only', () => {
    fs.writeFileSync(path.join(dir, 'components/thin.mdx'), page('noindex, follow'));
    fs.writeFileSync(path.join(dir, 'components/index.mdx'), page('noindex, follow'));
    fs.writeFileSync(path.join(dir, 'components/full.mdx'), page('index, follow'));
    expect(findNoindexPaths(dir)).toEqual(new Set(['/components/thin/', '/components/']));
  });
});
