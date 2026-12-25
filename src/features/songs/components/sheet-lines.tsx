import type { ChordWord, SheetLine } from '@/lib/music/sheet';
import { isFixedLayout } from '@/lib/music/sheet';
import { formatKey } from '@/lib/music/key';
import { cn } from '@/lib/utils';

/**
 * Words with their chords attached (ChordPro lines always; chords typed above words once the view
 * wraps, BR-18.11). Every word is one unbreakable piece, so a line breaks between words and each
 * chord stays over the place it is played. A chord's row is there even when the part has none,
 * which keeps all the words of a line on one baseline.
 */
function LyricsLine({ words, wrap }: { words: ChordWord[]; wrap: boolean }) {
  return (
    <p className={cn('font-mono', !wrap && 'whitespace-nowrap')}>
      {words.map((word, w) => (
        <span key={w} className="inline-block align-bottom whitespace-pre">
          {word.map((part, p) => (
            <span key={p} className="inline-flex flex-col align-bottom">
              {/* One character of room after a chord, so two chords never touch. */}
              <span className={cn('font-semibold', part.chord && 'pr-[1ch]')}>
                {part.chord || '\u00a0'}
              </span>
              <span className="text-foreground/85">{part.text || '\u00a0'}</span>
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

/**
 * A chord sheet on screen (FR-18). Sizes are in `em`, so the surrounding font size scales the
 * whole sheet. Text is rendered as text, never as markup.
 *
 * As typed (`wrap` off): chords and words are fixed-width and never wrap, so chords typed above
 * words stay above them and a long line scrolls sideways. With `wrap` on (the caller passes lines
 * through `pairLines` first) lines break at the edge of the screen; lines whose layout is the
 * point, such as tablature, still scroll sideways on their own.
 */
export function SheetLines({ lines, wrap = false }: { lines: SheetLine[]; wrap?: boolean }) {
  return (
    <div className={cn('pb-1 leading-[1.45]', !wrap && 'overflow-x-auto')}>
      {lines.map((line, index) => {
        switch (line.kind) {
          case 'heading':
            return (
              <h2
                key={index}
                className="mt-[1.6em] mb-[0.4em] border-b border-border pb-[0.2em] font-sans text-[1.2em] font-semibold tracking-tight first:mt-0"
              >
                {line.text}
              </h2>
            );
          case 'label':
            return (
              <p
                key={index}
                className="mt-[0.9em] font-sans text-[0.7em] font-medium tracking-widest text-muted-foreground uppercase first:mt-0"
              >
                {line.text}
              </p>
            );
          case 'chords':
            return (
              <pre
                key={index}
                className={cn(
                  'font-mono font-semibold',
                  wrap ? 'whitespace-pre-wrap' : 'whitespace-pre',
                )}
              >
                {line.text}
              </pre>
            );
          case 'lyrics':
            return <LyricsLine key={index} words={line.words} wrap={wrap} />;
          case 'text':
            return (
              <pre
                key={index}
                className={cn(
                  'font-mono text-foreground/85',
                  !wrap
                    ? 'whitespace-pre'
                    : isFixedLayout(line.text)
                      ? 'overflow-x-auto whitespace-pre'
                      : 'break-words whitespace-pre-wrap',
                )}
              >
                {line.text}
              </pre>
            );
          case 'blank':
            return <div key={index} aria-hidden className="h-[1em]" />;
        }
      })}
    </div>
  );
}

export interface SheetDetailValues {
  key: string | null;
  capo: number | null;
  tempo: number | null;
  note: string | null;
}

/** The optional details above a sheet: key, capo, tempo and a note. Renders nothing when all are empty. */
export function SheetDetails({ details }: { details: SheetDetailValues }) {
  const facts = [
    details.key && { label: 'Key', value: formatKey(details.key) },
    details.capo && { label: 'Capo', value: `Fret ${details.capo}` },
    details.tempo && { label: 'Tempo', value: `${details.tempo} BPM` },
  ].filter((f): f is { label: string; value: string } => Boolean(f));
  if (facts.length === 0 && !details.note) return null;
  return (
    <div className="space-y-2 font-sans text-sm">
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-baseline gap-2">
              <dt className="eyebrow">{fact.label}</dt>
              <dd className="font-medium">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {details.note && <p className="text-muted-foreground">{details.note}</p>}
    </div>
  );
}
