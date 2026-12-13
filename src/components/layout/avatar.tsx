import { AVATAR_SIZE, findAvatar, pixelRuns } from '@/lib/avatars';
import { cn } from '@/lib/utils';

/** "Maya Rao" → "MR", "Dev" → "D". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

// The drawing fills two thirds of the circle, so no corner of the 16 x 16 grid is cut off.
const MARGIN = AVATAR_SIZE / 4;
const VIEW_BOX = `${-MARGIN} ${-MARGIN} ${AVATAR_SIZE + 2 * MARGIN} ${AVATAR_SIZE + 2 * MARGIN}`;

/**
 * A member in a circle: the picture they chose, or their initials. Decorative: put the name next
 * to it or in a label.
 */
export function Avatar({
  name,
  avatar,
  className,
}: {
  name: string;
  /** Key of a built-in picture (src/lib/avatars). Unknown or empty: initials. */
  avatar?: string | null;
  className?: string;
}) {
  const picture = findAvatar(avatar);
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-medium text-foreground',
        className,
      )}
    >
      {picture ? (
        <svg
          viewBox={VIEW_BOX}
          className="size-full"
          shapeRendering="crispEdges"
          fill="currentColor"
        >
          {pixelRuns(picture).map((run) => (
            <rect key={`${run.x}-${run.y}`} x={run.x} y={run.y} width={run.width} height={1} />
          ))}
        </svg>
      ) : (
        initials(name)
      )}
    </span>
  );
}
