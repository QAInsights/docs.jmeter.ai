import fs from 'node:fs';
import path from 'node:path';

const NOINDEX_META = /^\s+name:\s*["']?robots["']?\s*\r?\n\s+content:\s*["']?[^\r\n]*\bnoindex\b/m;

export function hasNoindexFrontmatter(source) {
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  return NOINDEX_META.test(frontmatter);
}

/** Site pathnames (with trailing slash) of docs whose frontmatter sets a robots noindex tag. */
export function findNoindexPaths(docsDir) {
  const paths = new Set();
  for (const file of fs.readdirSync(docsDir, { recursive: true })) {
    if (!/\.mdx?$/.test(file)) continue;
    if (!hasNoindexFrontmatter(fs.readFileSync(path.join(docsDir, file), 'utf8'))) continue;
    const slug = file.split(path.sep).join('/').replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '');
    paths.add(slug ? `/${slug}/` : '/');
  }
  return paths;
}
