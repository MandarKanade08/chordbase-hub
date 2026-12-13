import { describe, expect, it } from 'vitest';
import {
  CHORD_SEARCH,
  chordSearchUrl,
  chordSearchWithArtistUrl,
  parseChordLink,
  primaryArtist,
  searchTitle,
} from './chords';
import { LYRICS_SEARCH, lyricsSearchUrl } from './lyrics';

const value = (url: string) => new URL(url).searchParams.get('value');

describe('chordSearchUrl (BR-03.9: by the song name alone)', () => {
  it('searches the chord site for the title only, limited to chords', () => {
    const url = new URL(chordSearchUrl('Hotel California'));
    expect(`${url.origin}${url.pathname}`).toBe(CHORD_SEARCH.searchUrl);
    expect(url.searchParams.get('search_type')).toBe('title');
    expect(url.searchParams.get('value')).toBe('Hotel California');
    expect(url.searchParams.get('type')).toBe('300');
  });

  it('leaves out notes in brackets, which the site does not have in its titles', () => {
    expect(value(chordSearchUrl('Perfect (Live)'))).toBe('Perfect');
    expect(value(chordSearchUrl('Creep [Remastered 2011] (Acoustic)'))).toBe('Creep');
    expect(value(chordSearchUrl('  Yellow  '))).toBe('Yellow');
    // A title that is nothing but a bracket is kept as it is.
    expect(value(chordSearchUrl('(Untitled)'))).toBe('(Untitled)');
    expect(searchTitle('Tum   Hi  Ho')).toBe('Tum Hi Ho');
  });

  it('encodes characters that are special in a URL', () => {
    const url = chordSearchUrl('Rock & Roll #1?');
    expect(url).not.toMatch(/[ #]/);
    expect(url.split('?')).toHaveLength(2);
    expect(value(url)).toBe('Rock & Roll #1?');
  });

  it('is always an https link', () => {
    expect(new URL(chordSearchUrl('Yellow')).protocol).toBe('https:');
  });
});

describe('chordSearchWithArtistUrl (the narrower, second search)', () => {
  it('adds only the first-named artist', () => {
    expect(value(chordSearchWithArtistUrl('Shallow', 'Lady Gaga & Bradley Cooper')!)).toBe(
      'Shallow Lady Gaga',
    );
    expect(
      value(chordSearchWithArtistUrl('Kesariya', 'Pritam, Arijit Singh & Amitabh Bhattacharya')!),
    ).toBe('Kesariya Pritam');
    const url = new URL(chordSearchWithArtistUrl('Hotel California (Live)', 'Eagles')!);
    expect(url.searchParams.get('value')).toBe('Hotel California Eagles');
    expect(url.searchParams.get('type')).toBe('300');
  });

  it('does not exist for a song without an artist', () => {
    for (const artist of [undefined, null, '', '   ']) {
      expect(chordSearchWithArtistUrl('Creep', artist)).toBeNull();
    }
  });
});

describe('primaryArtist', () => {
  it.each([
    ['Eagles', 'Eagles'],
    ['Lady Gaga & Bradley Cooper', 'Lady Gaga'],
    ['Pritam, Arijit Singh & Amitabh Bhattacharya', 'Pritam'],
    ['Drake feat. Rihanna', 'Drake'],
    ['Drake ft Rihanna', 'Drake'],
    ['Calvin Harris featuring Rihanna', 'Calvin Harris'],
    ['Ritviz x Nucleya', 'Ritviz'],
    ['A; B', 'A'],
    // Not split: a slash or "and" is often part of one name.
    ['AC/DC', 'AC/DC'],
    ['Florence and the Machine', 'Florence and the Machine'],
    ['X Ambassadors', 'X Ambassadors'],
  ])('%s -> %s', (credit, expected) => {
    expect(primaryArtist(credit)).toBe(expected);
  });

  it('is null when there is no artist', () => {
    expect(primaryArtist(null)).toBeNull();
    expect(primaryArtist('  ')).toBeNull();
  });
});

describe('parseChordLink (BR-03.10: quick add from a pasted link)', () => {
  it('reads the song and artist from an Ultimate Guitar link', () => {
    expect(
      parseChordLink('https://tabs.ultimate-guitar.com/tab/eagles/hotel-california-chords-46190'),
    ).toEqual({
      chordUrl: 'https://tabs.ultimate-guitar.com/tab/eagles/hotel-california-chords-46190',
      title: 'Hotel California',
      artist: 'Eagles',
    });
  });

  it.each([
    [
      'the-non-violinist-project/kesariya-x-pavizha-mazha-chords-4840934',
      'Kesariya X Pavizha Mazha',
      'The Non Violinist Project',
    ],
    ['oasis/wonderwall-tabs-27596', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall-ukulele-chords-1234', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall-guitar-pro-99', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall-bass-7', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall-official-1947141', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall-1234', 'Wonderwall', 'Oasis'],
    ['oasis/wonderwall', 'Wonderwall', 'Oasis'],
  ])('%s', (path, title, artist) => {
    expect(parseChordLink(`https://tabs.ultimate-guitar.com/tab/${path}`)).toMatchObject({
      title,
      artist,
    });
  });

  it('leaves the artist empty for the site’s collections', () => {
    expect(
      parseChordLink(
        'https://tabs.ultimate-guitar.com/tab/misc-soundtrack/aashiqui-2-tum-hi-ho-chords-1425512',
      ),
    ).toMatchObject({ title: 'Aashiqui 2 Tum Hi Ho', artist: null });
  });

  it('accepts the other host names, any letter case, spaces around it, and drops parameters', () => {
    expect(
      parseChordLink(
        '  HTTPS://WWW.Ultimate-Guitar.com/tab/Eagles/Hotel-California-Chords-46190?utm_source=x#top ',
      ),
    ).toEqual({
      chordUrl: 'https://www.ultimate-guitar.com/tab/Eagles/Hotel-California-Chords-46190',
      title: 'Hotel California',
      artist: 'Eagles',
    });
    expect(parseChordLink('http://ultimate-guitar.com/tab/a-ha/take-on-me-chords-1')).toMatchObject(
      {
        title: 'Take On Me',
        artist: 'A Ha',
      },
    );
  });

  it.each([
    '',
    'hotel california',
    'https://example.com/tab/eagles/hotel-california-chords-46190',
    'https://evil-ultimate-guitar.com/tab/eagles/hotel-california-chords-46190',
    'https://tabs.ultimate-guitar.com/',
    'https://tabs.ultimate-guitar.com/tab/eagles',
    'https://tabs.ultimate-guitar.com/artist/eagles/hotel-california-chords-46190',
    'https://tabs.ultimate-guitar.com/tab/eagles/hotel-california-chords-46190/extra',
    'https://www.ultimate-guitar.com/search.php?value=hotel',
    'javascript://tabs.ultimate-guitar.com/tab/a/b',
    'ftp://tabs.ultimate-guitar.com/tab/a/b-chords-1',
    'https://tabs.ultimate-guitar.com/tab/eagles/-46190',
  ])('is null for %j', (input) => {
    expect(parseChordLink(input)).toBeNull();
  });

  it('keeps a name that is itself a kind word', () => {
    // "chords" is the whole name here, not a suffix to strip.
    expect(
      parseChordLink('https://tabs.ultimate-guitar.com/tab/eagles/chords-46190'),
    ).toMatchObject({ title: 'Chords', artist: 'Eagles' });
  });
});

describe('lyricsSearchUrl (BR-03.11)', () => {
  it('is a web search for the song name plus "lyrics"', () => {
    const url = new URL(lyricsSearchUrl('Tum Hi Ho (From "Aashiqui 2")'));
    expect(`${url.origin}${url.pathname}`).toBe(LYRICS_SEARCH.searchUrl);
    expect(url.searchParams.get('q')).toBe('Tum Hi Ho lyrics');
    expect(url.protocol).toBe('https:');
  });

  it('encodes special characters', () => {
    const url = lyricsSearchUrl('Rock & Roll #1?');
    expect(url).not.toMatch(/[ #]/);
    expect(new URL(url).searchParams.get('q')).toBe('Rock & Roll #1? lyrics');
  });
});
