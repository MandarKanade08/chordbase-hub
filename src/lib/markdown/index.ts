// A reader for the small part of Markdown the member guide is written in, so the site can show
// docs/guides/usage.md as its Help page (BR-02.8) without a Markdown library. Pure functions that
// turn text into a tree; a component renders the tree as React elements, so nothing in the text
// is ever treated as HTML.
//
// Understood: headings (#, ##, ###), paragraphs, bullet and numbered lists (one level), tables,
// fenced code blocks, and inside a line **bold**, *italic*, `code` and [links](target).
// Anything else is shown as plain text. A test checks that the guide stays within this.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'em'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; id: string; text: string; children: Inline[] }
  | { kind: 'paragraph'; children: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { kind: 'code'; text: string };

/** The anchor GitHub gives a heading: "Who can do what" -> "who-can-do-what". */
export function slugify(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[`*~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** Links the Help page will follow: a place on the same page, a page of the app, or https. */
export function isSafeHref(href: string): boolean {
  return (
    /^#[\w-]+$/.test(href) || /^\/(?!\/)[\w\-/]*$/.test(href) || /^https:\/\/[^\s]+$/.test(href)
  );
}

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\s][^*\n]*\*)|(\[[^\]\n]+\]\([^)\s]+\))/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index;
    if (index > last) out.push({ kind: 'text', text: text.slice(last, index) });
    const token = match[0];
    if (token.startsWith('`')) {
      out.push({ kind: 'code', text: token.slice(1, -1) });
    } else if (token.startsWith('**')) {
      out.push({ kind: 'strong', children: parseInline(token.slice(2, -2)) });
    } else if (token.startsWith('*')) {
      out.push({ kind: 'em', children: parseInline(token.slice(1, -1)) });
    } else {
      const close = token.indexOf('](');
      const children = parseInline(token.slice(1, close));
      const href = token.slice(close + 2, -1);
      // A link to anywhere unexpected is shown as its text only.
      if (isSafeHref(href)) out.push({ kind: 'link', href, children });
      else out.push(...children);
    }
    last = index + token.length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

/** The text of inline content without its markup, for anchors and for the table of contents. */
export function plainText(inline: Inline[]): string {
  return inline.map((part) => ('text' in part ? part.text : plainText(part.children))).join('');
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => parseInline(cell.trim()));

const isTableRow = (line: string) => line.trimStart().startsWith('|');
const isRule = (line: string) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+\.\s+(.*)$/;
const HEADING = /^(#{1,3})\s+(.+)$/;
const FENCE = /^```/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  let i = 0;

  const startsBlock = (line: string) =>
    line.trim() === '' ||
    HEADING.test(line) ||
    FENCE.test(line) ||
    isTableRow(line) ||
    BULLET.test(line) ||
    NUMBERED.test(line);

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    if (FENCE.test(line)) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i] ?? '')) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      i += 1; // the closing fence
      blocks.push({ kind: 'code', text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading?.[1] && heading[2]) {
      const children = parseInline(heading[2].trim());
      const text = plainText(children);
      // A repeated heading gets "-1", "-2"… like on GitHub, so every anchor is unique.
      const base = slugify(text);
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      blocks.push({
        kind: 'heading',
        level: heading[1].length as 1 | 2 | 3,
        id: seen === 0 ? base : `${base}-${seen}`,
        text,
        children,
      });
      i += 1;
      continue;
    }

    if (isTableRow(line) && isRule(lines[i + 1] ?? '')) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i] ?? '')) {
        rows.push(cells(lines[i] ?? ''));
        i += 1;
      }
      blocks.push({ kind: 'table', head, rows });
      continue;
    }

    const ordered = NUMBERED.test(line);
    if (ordered || BULLET.test(line)) {
      const pattern = ordered ? NUMBERED : BULLET;
      const items: Inline[][] = [];
      for (let item = pattern.exec(lines[i] ?? ''); item; item = pattern.exec(lines[i] ?? '')) {
        items.push(parseInline((item[1] ?? '').trim()));
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    const text: string[] = [];
    while (i < lines.length && !startsBlock(lines[i] ?? '')) {
      text.push((lines[i] ?? '').trim());
      i += 1;
    }
    // A line that looks like a table row without its rule line lands here too.
    if (text.length === 0) {
      text.push(line.trim());
      i += 1;
    }
    blocks.push({ kind: 'paragraph', children: parseInline(text.join(' ')) });
  }
  return blocks;
}
