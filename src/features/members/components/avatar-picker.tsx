import { Avatar } from '@/components/layout/avatar';
import { AVATARS } from '@/lib/avatars';

/**
 * Choose a built-in picture, or none (initials). Plain radio buttons inside the surrounding form:
 * works without JavaScript and with the keyboard (arrow keys move, as in any radio group).
 */
export function AvatarPicker({ name, current }: { name: string; current: string | null }) {
  const known = AVATARS.some((a) => a.key === current);
  const choices = [{ key: '', label: 'Initials' }, ...AVATARS];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Picture</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <label key={choice.key || 'initials'} className="cursor-pointer" title={choice.label}>
            <input
              type="radio"
              name="avatar"
              value={choice.key}
              defaultChecked={choice.key === (known ? current : '')}
              className="peer sr-only"
            />
            <Avatar
              name={name}
              avatar={choice.key || null}
              className="size-12 text-sm ring-offset-2 ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-foreground"
            />
            <span className="sr-only">{choice.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
