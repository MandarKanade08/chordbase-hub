import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkFiles, slug, stripCode } from './check-docs.mjs';

const dirs = [];
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-check-'));
  dirs.push(dir);
  const paths = [];
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    paths.push(full);
  }
  return paths;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('slug', () => {
  it('matches GitHub heading anchors', () => {
    expect(slug('7. Definition of Done (acceptance scenario)')).toBe(
      '7-definition-of-done-acceptance-scenario',
    );
    expect(slug('FR-04 Event song votes (view only) — MVP')).toBe(
      'fr-04-event-song-votes-view-only--mvp',
    );
  });
});

describe('stripCode', () => {
  it('removes fenced and inline code', () => {
    expect(stripCode('a `b](c)` d\n```\n[x](missing.md)\n```\ne')).toBe('a  d\n\ne');
  });
});

describe('checkFiles', () => {
  it('accepts valid file and anchor links', () => {
    const files = project({
      'a.md': '# A\n[b](b.md#section-two) [self](#a)',
      'b.md': '# B\n## Section two',
    });
    expect(checkFiles(files)).toEqual([]);
  });

  it('reports missing files and missing anchors', () => {
    const files = project({ 'a.md': '# A\n[x](nope.md) [y](b.md#ghost)', 'b.md': '# B' });
    const problems = checkFiles(files);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/missing file nope\.md/);
    expect(problems[1]).toMatch(/missing anchor b\.md#ghost/);
  });

  it('keeps inline code inside headings when building anchors', () => {
    const files = project({
      'a.md': '# A\n[x](b.md#8-changes-versus-ideamd)',
      'b.md': '# B\n## 8. Changes versus `idea.md`',
    });
    expect(checkFiles(files)).toEqual([]);
  });

  it('ignores external links and code snippets that look like links', () => {
    const files = project({ 'a.md': '# A\n[w](https://example.com) `](#|b)`' });
    expect(checkFiles(files)).toEqual([]);
  });
});
