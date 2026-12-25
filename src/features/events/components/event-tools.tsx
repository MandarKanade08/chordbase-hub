'use client';

import { CalendarPlus, Check, Copy, CopyPlus, Share2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';

interface Props {
  eventId: string;
  eventName: string;
  /** The setlist as plain text, made on the server (`setlistText`). */
  text: string;
  /** Whether the setlist has songs: an empty one is not worth copying into a new event. */
  hasSongs: boolean;
}

const noop = () => () => {};

/**
 * Whether to offer the phone's own share sheet. Only on touch devices: on a computer the same
 * browser feature opens a system dialog that is slower than pasting. False on the server and for
 * the first client render, so both render the same.
 */
function useCanShare(): boolean {
  return useSyncExternalStore(
    noop,
    () =>
      typeof navigator.share === 'function' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
    () => false,
  );
}

/**
 * Taking an event out of the app (BR-06.6, BR-06.7): copy the setlist as text for the group chat,
 * share it from a phone, download the event for a calendar, or start a new event with the same
 * songs. Quiet secondary controls; none of them changes anything.
 */
export function EventTools({ eventId, eventName, text, hasSongs }: Props) {
  const canShare = useCanShare();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // The browser refused (an old browser, or a page not served over HTTPS): show the text so
      // it can be selected and copied by hand.
      setFailed(true);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: eventName, text });
    } catch {
      // Closed without sharing, or refused: nothing to do.
    }
  }

  const tool = buttonVariants({ variant: 'outline', size: 'sm' });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          {copied ? (
            <Check aria-hidden className="size-4" />
          ) : (
            <Copy aria-hidden className="size-4" />
          )}
          {copied ? 'Copied' : 'Copy setlist'}
        </Button>
        {canShare && (
          <Button type="button" variant="outline" size="sm" onClick={share}>
            <Share2 aria-hidden className="size-4" />
            Share
          </Button>
        )}
        {/* A plain link to a file: the browser downloads it, and the phone offers its calendar. */}
        <a href={`/api/events/${eventId}/calendar`} download className={tool}>
          <CalendarPlus aria-hidden className="size-4" />
          Add to calendar
        </a>
        {hasSongs && (
          <Link href={`/events/new?from=event:${eventId}`} className={tool}>
            <CopyPlus aria-hidden className="size-4" />
            Use this setlist again
          </Link>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? 'The setlist was copied. Paste it into your chat.' : ''}
      </p>
      {failed && (
        <div className="space-y-1.5">
          <label htmlFor="setlist-text" className="block text-sm text-muted-foreground">
            Your browser did not allow copying. Select the text and copy it yourself:
          </label>
          <textarea
            id="setlist-text"
            readOnly
            rows={6}
            value={text}
            onFocus={(event) => event.currentTarget.select()}
            className="field h-auto py-2.5 font-mono text-sm"
          />
        </div>
      )}
    </div>
  );
}
