import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Markdown } from '@/components/markdown';
import { buttonVariants } from '@/components/ui/button';
import { APP } from '@/config/app';
import { parseMarkdown } from '@/lib/markdown';

export const metadata: Metadata = {
  title: 'Help',
  description: `How to use ${APP.name}: a guide for band members.`,
};

/**
 * The member guide, on the site itself (BR-02.8). It is the same file that is in the repository,
 * docs/guides/usage.md, read when the site is built: there is one guide, not two to keep in step.
 * The page uses nothing from the request (no session, no database), so it is built once as a
 * static page and anyone can open it, signed in or not. It holds no band data.
 */
const GUIDE = path.join(process.cwd(), 'docs', 'guides', 'usage.md');

export default function HelpPage() {
  const blocks = parseMarkdown(readFileSync(GUIDE, 'utf8'));
  const sections = blocks.filter((b) => b.kind === 'heading' && b.level === 2);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-6">
      <a
        href="#guide"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to the guide
      </a>
      <header className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <p className="text-sm font-semibold tracking-tight">{APP.name} · Help</p>
        {/* Signed in, this opens Home; otherwise the sign-in page. */}
        <Link href="/home" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Open the app
        </Link>
      </header>

      <nav aria-label="On this page" className="mt-6 rounded-xl border border-border p-4">
        <p className="eyebrow">On this page</p>
        <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {sections.map(
            (section) =>
              section.kind === 'heading' && (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="inline-block py-1.5 underline-offset-4 hover:underline"
                  >
                    {section.text}
                  </a>
                </li>
              ),
          )}
        </ul>
      </nav>

      <main id="guide" className="mt-8 pb-16">
        <Markdown blocks={blocks} />
      </main>
    </div>
  );
}
