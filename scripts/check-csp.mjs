#!/usr/bin/env node
/**
 * Guards the assumptions the shipped Content-Security-Policy relies on.
 *
 * `src-tauri/tauri.conf.json` serves this build under
 * `script-src 'self' 'wasm-unsafe-eval' ...` - no `'unsafe-inline'`, no
 * `'unsafe-eval'`. That is only safe to ship while the build actually produces
 * no inline script, because an inline `<script>` or an `onclick=` attribute
 * would be silently blocked at runtime and the app would come up blank with
 * only a console message to explain it.
 *
 * The policy was previously `'unsafe-inline' 'unsafe-eval'`, which meant any
 * script-injection defect in the frontend reached the app's native command
 * surface - the webview origin holds the Tauri capability grant. Tightening it
 * is only durable if a regression is loud, so this runs as part of `npm run
 * build` and fails the build rather than the app.
 *
 * It also checks that every policy we ship lets the app frame itself. The call
 * widget is a page of this origin in an iframe, so `frame-ancestors 'none'` or
 * `X-Frame-Options: DENY` stops all calls from loading, with nothing on screen
 * but a Join button that never finishes.
 *
 * Run manually: node scripts/check-csp.mjs [dist dir]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(process.argv[2] ?? join(ROOT, 'dist'));
const POLICY_FILES = [
  'docker-nginx.conf',
  '.github/webapp-release-template/nginx.conf',
  // Only there when this is checked out as the desktop repo's submodule.
  '../src-tauri/tauri.conf.json',
];

if (!existsSync(DIST)) {
  console.error('[check-csp] no build output - run the build first');
  process.exit(1);
}

const problems = [];

for (const name of readdirSync(DIST)) {
  if (!name.endsWith('.html')) continue;
  const html = readFileSync(join(DIST, name), 'utf8');

  // An inline <script> is any <script> without a src attribute that has a body.
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter(
    (m) => m[1].trim().length > 0,
  );
  for (const m of inline) {
    problems.push(
      `${name}: inline <script> (${m[1].trim().slice(0, 60)}...) - blocked without 'unsafe-inline'`,
    );
  }

  // Inline event handlers need 'unsafe-inline' too.
  for (const m of html.matchAll(/\son[a-z]+\s*=\s*["'][^"']*["']/gi)) {
    problems.push(`${name}: inline event handler ${m[0].trim().slice(0, 40)}`);
  }

  // javascript: URLs are blocked by script-src as well.
  if (/(?:href|src)\s*=\s*["']\s*javascript:/i.test(html)) {
    problems.push(`${name}: javascript: URL`);
  }
}

const framing = [];
for (const file of POLICY_FILES) {
  const path = join(ROOT, file);
  if (!existsSync(path)) continue;
  for (const [i, line] of readFileSync(path, 'utf8').split('\n').entries()) {
    if (line.trimStart().startsWith('#')) continue;
    if (/frame-ancestors(?! 'self')|X-Frame-Options "?DENY/i.test(line)) {
      framing.push(`${file}:${i + 1}`);
    }
  }
}
if (framing.length > 0) {
  console.error(
    "[check-csp] these forbid the app to frame its own call widget; use 'self' / SAMEORIGIN:",
  );
  for (const f of framing) console.error(`  - ${f}`);
  process.exit(1);
}

if (problems.length > 0) {
  console.error('[check-csp] the shipped CSP forbids inline script, but the build emitted some:\n');
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    '\nEither keep the script in a separate file (see public/global-shim.js for the\n' +
      'precedent), or - if it genuinely cannot be - add its sha256 to script-src in\n' +
      'src-tauri/tauri.conf.json and to the nginx templates. Do NOT reintroduce\n' +
      "'unsafe-inline': the webview origin holds this app's native command grant.",
  );
  process.exit(1);
}

console.log(
  '[check-csp] OK - no inline script, no inline handlers, no javascript: URLs, calls can be framed',
);
