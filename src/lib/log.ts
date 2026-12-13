/** Server-side log for unexpected errors: the error name only, never messages that may hold personal data. */
export function logUnexpected(scope: string): (error: unknown) => void {
  return (error) =>
    console.error(`${scope} failed:`, error instanceof Error ? error.name : 'unknown error');
}
