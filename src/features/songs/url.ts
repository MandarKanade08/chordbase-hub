/** Build a `/songs` URL that keeps the current filters and changes only what is given. */
export function songsHref(
  current: Record<string, string | undefined>,
  changes: Record<string, string | undefined> = {},
): string {
  const merged = { ...current, ...changes };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query ? `/songs?${query}` : '/songs';
}
