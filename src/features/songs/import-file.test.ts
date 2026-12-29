import { describe, expect, it } from 'vitest';
import {
  cleanValues,
  HEADING_LINE,
  IMPORT_LIMITS,
  readSongList,
  TEMPLATE_FILE,
  type ReadListResult,
} from './import-file';

type Read = Extract<ReadListResult, { ok: true }>;
const read = (text: string, options?: { withoutHeadings?: boolean }): Read => {
  const result = readSongList(text, options);
  if (!result.ok) throw new Error(result.message);
  return result;
};
const values = (text: string) => read(text).songs.map((song) => song.values);
const reason = (text: string) => {
  const result = readSongList(text);
  return result.ok ? null : result.reason;
};

describe('reading a list (BR-20.2)', () => {
  it('reads commas, semicolons and cells copied from a spreadsheet', () => {
    const song = { title: 'Perfect', artist: 'Ed Sheeran', preferredKey: 'G' };
    expect(values('Title,Artist,Preferred key\nPerfect,Ed Sheeran,G')).toEqual([song]);
    expect(values('Title;Artist;Preferred key\r\nPerfect;Ed Sheeran;G\r\n')).toEqual([song]);
    expect(values('Title\tArtist\tPreferred key\nPerfect\tEd Sheeran\tG')).toEqual([song]);
  });

  it('takes the headings in any order and spelling', () => {
    expect(values('KEY, Singer ,song name,Chords\nAm,Adele,Hello,https://x.test/a')).toEqual([
      { preferredKey: 'Am', artist: 'Adele', title: 'Hello', chordUrl: 'https://x.test/a' },
    ]);
  });

  it('keeps commas in a list that has only titles', () => {
    expect(values('Title\nHello, Goodbye\nYesterday')).toEqual([
      { title: 'Hello, Goodbye' },
      { title: 'Yesterday' },
    ]);
  });

  it('accepts the separator line of Excel, an AI chat’s fences and the UTF-8 marker', () => {
    expect(values('sep=;\r\nTitle;Artist\r\nA;B')).toEqual([{ title: 'A', artist: 'B' }]);
    expect(values('```csv\nTitle,Artist\nA,B\n```')).toEqual([{ title: 'A', artist: 'B' }]);
    expect(values('\uFEFFTitle\nA')).toEqual([{ title: 'A' }]);
  });

  it('knows the line of every song, past empty lines and notes with line breaks', () => {
    const list = read('```\nTitle,Notes\n\nA,"one\ntwo"\n,,\nB,\n```');
    expect(list.songs.map((song) => [song.line, song.values])).toEqual([
      [4, { title: 'A', notes: 'one\ntwo' }],
      [7, { title: 'B' }],
    ]);
  });

  it('reads the Songbook export back, and names the columns it does not use', () => {
    const list = read(
      'Title,Artist,Preferred key,Genre,Tags,Chords link,Lyrics link,YouTube link,Spotify link,Notes,Archived,Times played,Last played,Last key,Length\r\n' +
        "'-1,B,Am,Rock,slow; love,https://x.test/1,,,,'=note,no,3,2026-01-01,G,0:03:45\r\n",
    );
    expect(list.songs[0]?.values).toEqual({
      title: '-1',
      artist: 'B',
      preferredKey: 'Am',
      genre: 'Rock',
      tags: 'slow, love',
      chordUrl: 'https://x.test/1',
      notes: '=note',
      duration: '3:45',
    });
    expect(list.ignored).toEqual(['Archived', 'Times played', 'Last played', 'Last key']);
  });

  it('uses the first of two columns for the same thing, and says so', () => {
    const list = read('Title,Song,Artist\nA,B,C');
    expect(list.songs[0]?.values).toEqual({ title: 'A', artist: 'C' });
    expect(list.notices.join()).toContain('more than one column for Title');
  });

  it('marks a line with more values than columns instead of guessing', () => {
    const [bad, good] = read(
      'Title,Artist\nHello, Goodbye,The Beatles\nYesterday,The Beatles,,',
    ).songs;
    expect(bad?.problem).toContain('more values than there are columns');
    expect(good?.problem).toBeUndefined();
  });

  it('marks a missing quotation mark that joined several songs into one', () => {
    const problems = (text: string) => read(text).songs.map((song) => Boolean(song.problem));
    expect(
      problems('Title,Artist\n"Heroes,David Bowie\nPerfect,Ed Sheeran\n"Help!",The Beatles'),
    ).toEqual([true]);
    expect(problems('Title,Notes\nA,"one\nB,two\nC,"three"')).toEqual([true]);
    expect(problems('Title,Artist\nA,"B\nC"\nD,E')).toEqual([true, false]);
    // Several lines are fine in a note, and so is a line break around a value.
    expect(problems('Title,Notes\n"A\n","one\ntwo"')).toEqual([false]);
  });

  it('marks a value split at its comma by curly quotation marks', () => {
    const [bad, good] = read(
      'Title,Artist,Genre\n“Hello, Goodbye”,The Beatles\n“Heroes”,David Bowie',
    ).songs;
    expect(bad?.problem).toContain('curly');
    expect(good?.problem).toBeUndefined();
  });

  it('hints at a comma that may belong to a value, unless the list is written that way', () => {
    const hints = (text: string) => read(text).songs.map((song) => song.hints.length);
    expect(hints('Title,Artist,Genre\nHello, Goodbye,The Beatles\nA,B,C\nD,E,F')).toEqual([
      1, 0, 0,
    ]);
    expect(hints('Title,Artist,Genre\nHello, Goodbye,The Beatles')).toEqual([1]);
    expect(hints('Title, Artist\nA, B\nC, D')).toEqual([0, 0]);
    expect(hints('Title,Artist\nA, B\nC, D')).toEqual([0, 0]);
  });

  it('says that a column without a heading was not read, if it has values', () => {
    expect(read('Title,,Key\nPerfect,Ed Sheeran,G').notices).toEqual([
      'Column 2 has no heading, so its values were not read.',
    ]);
    expect(read('Title,,Key\nPerfect,,G').notices).toEqual([]);
  });

  it('says once that a heading is there several times', () => {
    expect(read('Title,Tags,Tags,Tags\nA,b,c,d').notices).toHaveLength(1);
  });

  it('marks titles and artists whose letters were lost, quickly', () => {
    for (const line of ['Tum Hi Ho,????? ????', '??? ?? ?? (Aashiqui 2),x', '??? - ????,x']) {
      expect(read(`Title,Artist\n${line}`).songs[0]?.problem).toContain('letters were lost');
    }
    for (const line of ['What??,x', 'Why?,?', 'Who Are You???,The Who']) {
      expect(read(`Title,Artist\n${line}`).songs[0]?.problem).toBeUndefined();
    }
    const started = performance.now();
    read(`Title\n${'?'.repeat(700_000)}x`);
    read(`Title\n${'? '.repeat(350_000)}x`);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it('marks titles whose letters were lost', () => {
    expect(read('Title\n?????? ??').songs[0]?.problem).toContain('CSV UTF-8');
    expect(read('Title\nWhy?').songs[0]?.problem).toBeUndefined();
    expect(read('Title\nBeyonc\uFFFD').notices.join()).toContain('could not be read');
  });

  it('reads a list without headings only when asked', () => {
    expect(reason('Perfect,Ed Sheeran')).toBe('no_heading');
    expect(read('Perfect,Ed Sheeran,G\nHello', { withoutHeadings: true }).songs).toMatchObject([
      { line: 1, values: { title: 'Perfect', artist: 'Ed Sheeran', preferredKey: 'G' } },
      { line: 2, values: { title: 'Hello' } },
    ]);
  });

  it('explains every list it cannot read', () => {
    expect(reason('  \n ')).toBe('empty');
    expect(reason(',,\n,')).toBe('empty');
    expect(reason('Artist,Key\nAdele,G')).toBe('no_title');
    // A list without headings whose first song happens to hold a heading word.
    expect(reason('Time,Pink Floyd')).toBe('no_title');
    expect(read('Time,Pink Floyd', { withoutHeadings: true }).songs).toHaveLength(1);
    expect(reason('Title,Artist\n')).toBe('no_songs');
    expect(reason(TEMPLATE_FILE)).toBe('no_songs');
    expect(reason('Title,Artist\nA,"B\nC,D')).toBe('open_quote');
    expect(reason(`Title\n${'A\n'.repeat(IMPORT_LIMITS.rows + 1)}`)).toBe('too_many');
    expect(read(`Title\n${'A\n'.repeat(IMPORT_LIMITS.rows)}`).songs).toHaveLength(500);
    expect(reason('x'.repeat(IMPORT_LIMITS.bytes + 1))).toBe('too_large');
    // Three bytes a letter: over the limit although there are fewer letters than bytes allowed.
    expect(reason('क'.repeat(IMPORT_LIMITS.bytes / 3 + 1))).toBe('too_large');
  });

  it('has a template that lists every column', () => {
    expect(TEMPLATE_FILE.startsWith('\uFEFFTitle,Artist,')).toBe(true);
    expect(read(`${HEADING_LINE}\nA`).ignored).toEqual([]);
  });
});

describe('tidying values (BR-20.3)', () => {
  const clean = (raw: Parameters<typeof cleanValues>[0]) => cleanValues(raw).values;

  it('puts text on one line and drops control characters, but keeps the lines of a note', () => {
    expect(clean({ title: ' A \n\u0000 B\u00a0C ', notes: 'one  \r\n\ttwo\u0007\n' })).toEqual({
      title: 'A B C',
      notes: 'one\n\ttwo',
    });
  });

  it('treats a dash or n/a as not known, except in a title', () => {
    expect(clean({ title: '-', artist: '-', genre: 'N/A', duration: 'null' })).toEqual({
      title: '-',
    });
  });

  it('completes a web address without https://, and nothing else', () => {
    expect(clean({ chordUrl: 'www.example.com/a' }).chordUrl).toBe('https://www.example.com/a');
    expect(clean({ chordUrl: 'http://example.com' }).chordUrl).toBe('http://example.com');
    for (const text of ['javascript:alert(1)', 'data:text/html,x', 'ask Bo', '//evil.test/x']) {
      expect(clean({ chordUrl: text }).chordUrl).toBe(text);
    }
  });

  it('reads a length a spreadsheet took for a time of day, and says so', () => {
    expect(cleanValues({ duration: '03:45:00' })).toEqual({
      values: { duration: '3:45' },
      hints: ['Length 03:45:00 was read as 3:45 (minutes and seconds).'],
    });
    expect(cleanValues({ duration: '00:03:45' })).toEqual({
      values: { duration: '3:45' },
      hints: [],
    });
    expect(clean({ duration: '1:02:03' }).duration).toBe('1:02:03');
    // Possible as written, and what our own export writes for 65 minutes: kept, with a question.
    const long = cleanValues({ duration: '1:05:00' });
    expect(long.values.duration).toBe('1:05:00');
    expect(long.hints.join()).toContain('If the song is 1:05 long');
    expect(clean({ duration: '2:00:00' }).duration).toBe('2:00:00');
    expect(clean({ duration: '2:01:00' }).duration).toBe('2:01');
    expect(clean({ duration: 'long' }).duration).toBe('long');
  });

  it('says how it read a key in capitals', () => {
    expect(cleanValues({ preferredKey: 'AM' })).toEqual({
      values: { preferredKey: 'A' },
      hints: ['Key AM was read as A major. For minor write a small m.'],
    });
    expect(cleanValues({ preferredKey: 'Am' }).hints).toEqual([]);
  });

  it('changes nothing the second time', () => {
    const raw = {
      title: " ''=A ",
      artist: "'+B",
      preferredKey: 'f# minor',
      tags: ' a ;b,, c',
      chordUrl: 'x.test/a',
      notes: ' a\r\nb ',
      duration: '3:45:00',
    };
    const once = clean(raw);
    expect(clean(once)).toEqual(once);
  });

  it('ignores anything that is not text', () => {
    expect(cleanValues({ title: 5 as unknown as string }).values).toEqual({});
  });
});
