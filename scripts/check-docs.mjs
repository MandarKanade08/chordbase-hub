// Verifies relative links and #anchors in all Markdown files (ADR-0001). Offline, no dependencies.
//   npm run docs:check
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.next', 'coverage', '.git', '.data']);
// Historical brainstorm kept verbatim; not part of the maintained docs.
const SKIP_FILES = new Set(['idea.md']);

function collect(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (entry.name.endsWith('.md') && !SKIP_FILES.has(path.relative(root, full)))
      out.push(full);
  }
  return out;
}

/** GitHub-style heading slug. */
export function slug(heading) {
  return heading
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** Remove fenced code blocks. */
export function stripFences(text) {
  return text.replace(/```[\s\S]*?```/g, '');
}

/** Remove fenced code blocks and inline code so snippets are not mistaken for links. */
export function stripCode(text) {
  return stripFences(text).replace(/`[^`\n]*`/g, '');
}

export function checkFiles(files) {
  const anchors = new Map();
  for (const file of files) {
    const set = new Set();
    // Headings keep inline code (it is part of the anchor); only fenced blocks are removed.
    for (const line of stripFences(fs.readFileSync(file, 'utf8')).split('\n')) {
      const m = line.match(/^#{1,6}\s+(.*)/);
      if (m?.[1]) set.add(slug(m[1]));
    }
    anchors.set(file, set);
  }
  const problems = [];
  for (const file of files) {
    const text = stripCode(fs.readFileSync(file, 'utf8'));
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const url = m[1];
      if (!url || /^(https?:|mailto:)/.test(url)) continue;
      const [target, anchor] = url.split('#');
      const resolved = target ? path.resolve(path.dirname(file), target) : file;
      if (!fs.existsSync(resolved)) {
        problems.push(`${path.relative(root, file)}: missing file ${url}`);
      } else if (anchor && resolved.endsWith('.md') && !anchors.get(resolved)?.has(anchor)) {
        problems.push(`${path.relative(root, file)}: missing anchor ${url}`);
      }
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = collect(root);
  const problems = checkFiles(files);
  for (const p of problems) console.error(p);
  console.log(`Checked ${files.length} Markdown files, ${problems.length} problem(s).`);
  process.exit(problems.length ? 1 : 0);
}
