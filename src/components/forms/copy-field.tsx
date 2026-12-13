'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** Read-only box with a copy button, for one-time invite and reset links. */
export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the text is selectable, so the user can copy it by hand.
    }
  }

  return (
    <div className="flex max-w-xl gap-2">
      <input
        readOnly
        value={value}
        aria-label="Link to share"
        onFocus={(e) => e.currentTarget.select()}
        className="field min-w-0 flex-1 bg-muted font-mono text-sm"
      />
      <Button type="button" variant="outline" onClick={copy}>
        {copied ? (
          <Check aria-hidden className="size-4" />
        ) : (
          <Copy aria-hidden className="size-4" />
        )}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}
