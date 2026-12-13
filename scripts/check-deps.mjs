// Offline supply-chain checks on package-lock.json (ADR-0018). Fails on anything that is not
// explicitly allow-listed below. Run via `npm run deps:check` (part of `npm run verify`).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Packages allowed to ship an install script. They work without it (see .npmrc ignore-scripts). */
export const INSTALL_SCRIPT_ALLOWLIST = new Set(['esbuild', 'fsevents']);

/** Licences that are acceptable everywhere. */
export const LICENSE_ALLOWLIST = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'MPL-2.0',
  'CC-BY-4.0',
  'Python-2.0',
]);

/** LGPL is accepted only for these *optional, platform-specific, dynamically linked* binaries. */
export const LGPL_ALLOWED_PREFIXES = ['@img/sharp-'];

/** Deprecated packages we knowingly accept (name -> why). Anything else fails the check. */
export const DEPRECATED_ALLOWLIST = new Map([
  [
    'eslint',
    'ESLint 9 is flagged unsupported; eslint-config-next does not yet support ESLint 10. Dev-only.',
  ],
  [
    '@esbuild-kit/core-utils',
    'Pulled in by drizzle-kit; merged into tsx upstream. Dev-only; esbuild is overridden.',
  ],
  ['@esbuild-kit/esm-loader', 'Pulled in by drizzle-kit; merged into tsx upstream. Dev-only.'],
]);

const bareName = (key) => key.split('node_modules/').pop();

/** Pure analysis of a parsed lockfile. Returns a list of human-readable problems. */
export function analyzeLock(lock) {
  const problems = [];
  for (const [key, pkg] of Object.entries(lock.packages ?? {})) {
    if (!key || pkg.link) continue;
    const name = bareName(key);
    const id = `${name}@${pkg.version}`;

    if (!pkg.resolved || !pkg.resolved.startsWith('https://registry.npmjs.org/')) {
      problems.push(`${id}: not resolved from the npm registry (${pkg.resolved ?? 'no source'})`);
    }
    if (!pkg.integrity) problems.push(`${id}: missing integrity hash`);

    if (pkg.hasInstallScript && !INSTALL_SCRIPT_ALLOWLIST.has(name)) {
      problems.push(`${id}: has an install script and is not allow-listed`);
    }

    if (pkg.deprecated && !DEPRECATED_ALLOWLIST.has(name)) {
      problems.push(`${id}: deprecated (${pkg.deprecated})`);
    }

    const license = String(pkg.license ?? 'UNKNOWN');
    const lgpl = /LGPL/.test(license);
    if (lgpl) {
      if (!LGPL_ALLOWED_PREFIXES.some((p) => name.startsWith(p)) || !pkg.optional) {
        problems.push(`${id}: LGPL licence outside the allowed optional binaries (${license})`);
      }
    } else if (
      !license.split(/ (?:AND|OR) /).every((l) => LICENSE_ALLOWLIST.has(l.replace(/[()]/g, '')))
    ) {
      problems.push(`${id}: licence not allow-listed (${license})`);
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lock = JSON.parse(fs.readFileSync(path.resolve('package-lock.json'), 'utf8'));
  const problems = analyzeLock(lock);
  for (const p of problems) console.error(p);
  const count = Object.keys(lock.packages ?? {}).length - 1;
  console.log(`Checked ${count} locked packages, ${problems.length} problem(s).`);
  process.exit(problems.length ? 1 : 0);
}
