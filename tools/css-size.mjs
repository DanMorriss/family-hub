// The 300-line limit eslint.config.mjs sets for components, for stylesheets too: a stylesheet
// over it fails `npm run lint`. Blank lines and comments don't count. Split a big one into parts
// (as src/styles/) rather than raising the limit.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_LINES } from './limits.mjs';

const SRC = join(import.meta.dirname, '..', 'src');

function* stylesheets(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* stylesheets(path);
    else if (entry.name.endsWith('.css')) yield path;
  }
}

const codeLines = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => line.trim()).length;

const tooBig = [...stylesheets(SRC)]
  .map((path) => ({ path, lines: codeLines(readFileSync(path, 'utf8')) }))
  .filter(({ lines }) => lines > MAX_LINES);

for (const { path, lines } of tooBig) {
  console.error(`${path}: ${lines} lines of CSS, over the limit of ${MAX_LINES}`);
}
process.exit(tooBig.length ? 1 : 0);
