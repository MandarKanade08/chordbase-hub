import type { SheetLine } from '@/lib/music/sheet';
import { formatKey } from '@/lib/music/key';

/**
 * A chord sheet on screen (FR-18). Sizes are in `em`, so the surrounding font size scales the
 * whole sheet. Chords and words are fixed-width and never wrap: chords typed above words must
 * stay above them, so a long line scrolls sideways instead. Text is rendered as text, never as
 * markup.
 */
export function SheetLines({ lines }: { lines: SheetLine[] }) {
  return (
    <div className="overflow-x-auto pb-1 leading-[1.45]">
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
              <pre key={index} className="font-mono font-semibold whitespace-pre">
                {line.text}
              </pre>
            );
          case 'text':
            return (
              <pre key={index} className="font-mono whitespace-pre text-foreground/85">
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
