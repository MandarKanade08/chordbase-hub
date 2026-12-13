import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isSafeHref,
  parseInline,
  parseMarkdown,
  plainText,
  slugify,
  type Block,
  type Inline,
} from './index';

const text = (value: string): Inline => ({ kind: 'text', text: value });

describe('parseInline', () => {
  it('reads bold, italic, code and links, and leaves the rest as text', () => {
    expect(parseInline('Press **Add song** or *wait*, type `# ` then [go](#songbook).')).toEqual([
      text('Press '),
      { kind: 'strong', children: [text('Add song')] },
      text(' or '),
      { kind: 'em', children: [text('wait')] },
      text(', type '),
      { kind: 'code', text: '# ' },
      text(' then '),
      { kind: 'link', href: '#songbook', children: [text('go')] },
      text('.'),
    ]);
  });

  it('keeps markup characters inside code as they are', () => {
    expect(parseInline('`Am  G  **F**`')).toEqual([{ kind: 'code', text: 'Am  G  **F**' }]);
  });

  it('does not take a lone star or an unfinished mark for markup', () => {
    expect(parseInline('2 * 3 and **open')).toEqual([text('2 * 3 and **open')]);
  });

  it('shows a link to anywhere unexpected as its text only', () => {
    for (const href of ['http://plain.example', '//evil.example', 'data:x', 'mailto:a@b.c']) {
      expect(parseInline(`[click](${href})`)).toEqual([text('click')]);
    }
    // With brackets in the address the tail is left as text too; what matters is: no link.
    const parts = parseInline('[click](javascript:alert(1))');
    expect(parts.some((p) => p.kind === 'link')).toBe(false);
    expect(plainText(parts)).toBe('click)');
  });
});

describe('isSafeHref', () => {
  it.each(['#for-admins', '/home', '/songs/new', 'https://example.com/a?b=1'])('allows %s', (h) => {
    expect(isSafeHref(h)).toBe(true);
  });
  it.each([
    'javascript:alert(1)',
    'http://example.com',
    '//example.com',
    '',
    'mailto:a@b.c',
    '# x',
  ])('refuses %j', (h) => {
    expect(isSafeHref(h)).toBe(false);
  });
});

describe('parseMarkdown', () => {
  it('reads headings with GitHub-style anchors, unique when repeated', () => {
    const blocks = parseMarkdown(
      '# Title\n\n## Who can do what\n\n### Finding a song\n\n## Who can do what',
    );
    expect(blocks.map((b) => (b.kind === 'heading' ? [b.level, b.id, b.text] : b.kind))).toEqual([
      [1, 'title', 'Title'],
      [2, 'who-can-do-what', 'Who can do what'],
      [3, 'finding-a-song', 'Finding a song'],
      [2, 'who-can-do-what-1', 'Who can do what'],
    ]);
    expect(slugify('Chord sheets: your own chords, inside the site')).toBe(
      'chord-sheets-your-own-chords-inside-the-site',
    );
  });

  it('joins the lines of a paragraph and separates paragraphs at blank lines', () => {
    expect(parseMarkdown('one\ntwo\n\nthree')).toEqual([
      { kind: 'paragraph', children: [text('one two')] },
      { kind: 'paragraph', children: [text('three')] },
    ]);
  });

  it('reads bullet and numbered lists', () => {
    expect(parseMarkdown('- a\n- **b**\n\n1. first\n2. second')).toEqual([
      {
        kind: 'list',
        ordered: false,
        items: [[text('a')], [{ kind: 'strong', children: [text('b')] }]],
      },
      { kind: 'list', ordered: true, items: [[text('first')], [text('second')]] },
    ]);
  });

  it('reads a table, including empty cells', () => {
    const [table] = parseMarkdown(
      '| | Member | Admin |\n|---|---|---|\n| See | yes | yes |\n| Invite | | yes |',
    );
    expect(table).toMatchObject({ kind: 'table' });
    const t = table as Extract<Block, { kind: 'table' }>;
    expect(t.head.map(plainText)).toEqual(['', 'Member', 'Admin']);
    expect(t.rows.map((row) => row.map(plainText))).toEqual([
      ['See', 'yes', 'yes'],
      ['Invite', '', 'yes'],
    ]);
  });

  it('keeps a fenced block exactly, markup and spacing included', () => {
    expect(parseMarkdown('```text\n# Dus Bahane\nAm  G  **F**\n\n[Intro]\n```\nafter')).toEqual([
      { kind: 'code', text: '# Dus Bahane\nAm  G  **F**\n\n[Intro]' },
      { kind: 'paragraph', children: [text('after')] },
    ]);
  });

  it('never loops or loses text on odd input', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('| not a table')).toEqual([
      { kind: 'paragraph', children: [text('| not a table')] },
    ]);
    expect(parseMarkdown('```\nunclosed')).toEqual([{ kind: 'code', text: 'unclosed' }]);
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([
      { kind: 'paragraph', children: [text('<script>alert(1)</script>')] },
    ]);
  });
});

describe('the member guide as the Help page shows it (BR-02.8)', () => {
  const guide = readFileSync(
    fileURLToPath(new URL('../../../docs/guides/usage.md', import.meta.url)),
    'utf8',
  );
  const blocks = parseMarkdown(guide);
  const inlineOf = (block: Block): Inline[] => {
    switch (block.kind) {
      case 'heading':
      case 'paragraph':
        return block.children;
      case 'list':
        return block.items.flat();
      case 'table':
        return [...block.head.flat(), ...block.rows.flat(2)];
      case 'code':
        return [];
    }
  };
  const flatten = (parts: Inline[]): Inline[] =>
    parts.flatMap((p) => ('children' in p ? [p, ...flatten(p.children)] : [p]));
  const everything = blocks.flatMap((b) => flatten(inlineOf(b)));

  it('starts with one title and has the sections members look for', () => {
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(blocks.filter((b) => b.kind === 'heading' && b.level === 1)).toHaveLength(1);
    const sections = blocks.flatMap((b) => (b.kind === 'heading' && b.level === 2 ? [b.text] : []));
    expect(sections).toEqual(
      expect.arrayContaining(['Getting started', 'Songbook', 'Events and setlists', 'For admins']),
    );
  });

  it('gives every heading an anchor of its own', () => {
    const ids = blocks.flatMap((b) => (b.kind === 'heading' ? [b.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
  });

  it('links only to places that exist on the page, or to safe addresses', () => {
    const ids = new Set(blocks.flatMap((b) => (b.kind === 'heading' ? [b.id] : [])));
    const links = everything.flatMap((p) => (p.kind === 'link' ? [p.href] : []));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      if (href.startsWith('#')) expect(ids.has(href.slice(1)), href).toBe(true);
      else expect(isSafeHref(href), href).toBe(true);
    }
  });

  it('uses only Markdown the reader understands: no markup is left showing as text', () => {
    const leftovers = everything
      .flatMap((p) => (p.kind === 'text' ? [p.text] : []))
      .filter((t) => /\*\*|`|\]\(|^\s*#{1,6}\s|^\s*>|<\/?[a-z]/i.test(t));
    expect(leftovers).toEqual([]);
    // Nothing fell through as a paragraph that was meant to be a list, table or nested item.
    const paragraphs = blocks.flatMap((b) =>
      b.kind === 'paragraph' ? [plainText(b.children)] : [],
    );
    expect(paragraphs.filter((p) => /^(\||[-*] |\d+\. )/.test(p))).toEqual([]);
    expect(guide).not.toMatch(/^\s{2,}[-*] /m); // nested lists are not supported
  });
});
