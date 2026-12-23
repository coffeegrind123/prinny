#!/usr/bin/env node
/**
 * Fails the build when a chunk ships with its indentation.
 *
 * A plugin that rewrites chunks after the minifier can print them back pretty-printed, and
 * nothing looks wrong: vite-plugin-top-level-await did that to the entry chunk, which shipped at
 * 9.9 MB instead of 5.4 MB for months.
 *
 * Run manually: node scripts/check-minified.mjs [assets dir]
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS =
  process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');

// Pretty-printed chunks measured 27-38% indentation. Minified ones have next to none; the most
// is 4%, from multi-line strings in the spellchecker's worker.
const MAX_INDENTATION = 0.1;

const chunks = readdirSync(ASSETS).filter((name) => name.endsWith('.js'));
if (chunks.length === 0) {
  console.error(`[check-minified] no chunks in ${ASSETS}`);
  process.exit(1);
}

const unminified = chunks.flatMap((name) => {
  const code = readFileSync(join(ASSETS, name), 'utf8');
  const indentation = [...code.matchAll(/^[ \t]+/gm)].reduce((sum, [run]) => sum + run.length, 0);
  const share = indentation / code.length;
  return share > MAX_INDENTATION ? [`${name}: ${Math.round(share * 100)}% indentation`] : [];
});

if (unminified.length > 0) {
  console.error('[check-minified] these chunks are not minified:');
  unminified.forEach((line) => console.error(`  - ${line}`));
  process.exit(1);
}
console.log(`[check-minified] ${chunks.length} chunks minified`);
