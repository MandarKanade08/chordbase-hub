import { APP } from '@/config/app';

/** Where the MusicBrainz contact value may come from: the environment, else an admin-entered setting. */
export const CONTACT_SETTING_KEY = 'musicbrainz.contact';
export const CONTACT_MAX_LENGTH = 200;

const EMAIL = /^[^\s@()<>,;]+@[^\s@()<>,;]+\.[^\s@()<>,;]+$/;
// Values copied from the example file or docs are not real contact details.
const PLACEHOLDER =
  /your[-_ ]?(name|email|domain|address)|changeme|placeholder|@example\.|\/\/example\./i;
const FORBIDDEN_CHARS = /[\u0000-\u001f\u007f()]/;
// An address of this computer itself tells MusicBrainz nothing about how to reach its owner.
const LOCAL_HOST = /^(localhost|.+\.localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\])$/i;

export type ContactCheck = { ok: true; value: string } | { ok: false; error: string };

/**
 * A User-Agent contact must be a web address (http/https) or an email address, so MusicBrainz can
 * reach whoever runs this instance. No parentheses or control characters: the value goes into a header.
 */
export function parseContact(raw: string): ContactCheck {
  const value = raw.trim();
  if (!value) return { ok: false, error: 'Enter a web address or an email address.' };
  if (value.length > CONTACT_MAX_LENGTH) {
    return { ok: false, error: `Use at most ${CONTACT_MAX_LENGTH} characters.` };
  }
  if (FORBIDDEN_CHARS.test(value)) {
    return { ok: false, error: 'Remove parentheses and line breaks.' };
  }
  let isWebAddress = false;
  let isLocal = false;
  try {
    const url = new URL(value);
    isWebAddress = url.protocol === 'http:' || url.protocol === 'https:';
    isLocal = isWebAddress && LOCAL_HOST.test(url.hostname);
  } catch {
    isWebAddress = false;
  }
  if (isLocal) {
    return {
      ok: false,
      error:
        'That address only works on this computer. Enter a public web address or an email address where you can be reached.',
    };
  }
  if (!isWebAddress && !EMAIL.test(value)) {
    return { ok: false, error: 'Enter a web address starting with https:// or an email address.' };
  }
  if (PLACEHOLDER.test(value)) {
    return {
      ok: false,
      error: 'That looks like a placeholder. Enter a real web address or email.',
    };
  }
  return { ok: true, value };
}

export type ContactSource = 'env' | 'settings';

/** The contact to use: the environment value if it is a real one, else the stored setting, else none. */
export function effectiveContact(
  envValue: string | undefined,
  storedValue: string | null | undefined,
): { contact: string; source: ContactSource } | null {
  for (const [source, raw] of [
    ['env', envValue],
    ['settings', storedValue],
  ] as const) {
    if (!raw) continue;
    const checked = parseContact(raw);
    if (checked.ok) return { contact: checked.value, source };
  }
  return null;
}

/** `ChordBaseHub/<version> (<contact>)` (BR-14.4). Contains no member, band or session data. */
export function buildUserAgent(contact: string, version: string = APP.version): string {
  return `${APP.userAgentName}/${version} (${contact})`;
}
