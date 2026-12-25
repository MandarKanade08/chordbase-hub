import type { FieldSpec } from '@/components/forms/action-form';
import { CHORD_SEARCH } from '@/lib/music/chords';
import { formatDuration } from '@/lib/music/duration';
import { COMMON_KEYS } from '@/lib/music/key';
import { formatKey } from '@/lib/music/key';
import type { SongDetail } from '../service';

const KEY_OPTIONS = [
  { value: '', label: 'No preferred key' },
  ...COMMON_KEYS.map((key) => ({ value: key, label: formatKey(key) })),
];

/** Form fields shared by "Add a song" and "Edit song". Only the title is required (US-03.1). */
export type SongFormValues = Partial<
  Pick<
    SongDetail,
    | 'title'
    | 'artist'
    | 'genre'
    | 'tags'
    | 'preferredKey'
    | 'durationSeconds'
    | 'chordUrl'
    | 'lyricsUrl'
    | 'youtubeUrl'
    | 'spotifyUrl'
    | 'notes'
  >
>;

export function songFields(song?: SongFormValues): FieldSpec[] {
  const optional = { required: false } as const;
  return [
    { name: 'title', label: 'Title', defaultValue: song?.title },
    { name: 'artist', label: 'Artist', defaultValue: song?.artist ?? undefined, ...optional },
    {
      name: 'chordUrl',
      label: 'Chords link',
      type: 'url',
      defaultValue: song?.chordUrl ?? undefined,
      hint: `The address of the chords or tab page, for example on ${CHORD_SEARCH.label}.`,
      ...optional,
    },
    {
      name: 'lyricsUrl',
      label: 'Lyrics link',
      type: 'url',
      defaultValue: song?.lyricsUrl ?? undefined,
      hint: 'The address of a page with the words.',
      ...optional,
    },
    {
      name: 'youtubeUrl',
      label: 'YouTube link',
      type: 'url',
      defaultValue: song?.youtubeUrl ?? undefined,
      ...optional,
    },
    {
      name: 'spotifyUrl',
      label: 'Spotify link',
      type: 'url',
      defaultValue: song?.spotifyUrl ?? undefined,
      ...optional,
    },
    { name: 'genre', label: 'Genre', defaultValue: song?.genre ?? undefined, ...optional },
    {
      name: 'tags',
      label: 'Tags',
      defaultValue: song?.tags?.join(', '),
      hint: 'Separate with commas, for example: slow, acoustic. Up to 10.',
      ...optional,
    },
    {
      name: 'preferredKey',
      label: 'Preferred key',
      type: 'select',
      options: KEY_OPTIONS,
      defaultValue: song?.preferredKey ?? '',
      ...optional,
    },
    {
      // Posted as text and read into seconds by the validation (BR-03.13).
      name: 'duration',
      label: 'Length',
      placeholder: '3:45',
      defaultValue: song?.durationSeconds ? formatDuration(song.durationSeconds) : undefined,
      hint: 'Minutes and seconds. It adds up to the length of a setlist.',
      ...optional,
    },
    {
      name: 'notes',
      label: 'Notes',
      type: 'textarea',
      defaultValue: song?.notes ?? undefined,
      ...optional,
    },
  ];
}
