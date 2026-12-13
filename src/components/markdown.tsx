import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Block, Inline } from '@/lib/markdown';

// Renders the tree made by src/lib/markdown as React elements. Text stays text: there is no
// dangerouslySetInnerHTML anywhere, so a guide can never inject markup into the site.

function InlineContent({ parts }: { parts: Inline[] }): ReactNode {
  return parts.map((part, index) => {
    switch (part.kind) {
      case 'text':
        return part.text;
      case 'code':
        return (
          <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
            {part.text}
          </code>
        );
      case 'strong':
        return (
          <strong key={index} className="font-semibold text-foreground">
            <InlineContent parts={part.children} />
          </strong>
        );
      case 'em':
        return (
          <em key={index}>
            <InlineContent parts={part.children} />
          </em>
        );
      case 'link': {
        const className = 'font-medium text-foreground underline underline-offset-4';
        if (part.href.startsWith('https://')) {
          return (
            <a
              key={index}
              href={part.href}
              target="_blank"
              rel="noopener noreferrer"
              className={className}
            >
              <InlineContent parts={part.children} />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          );
        }
        return part.href.startsWith('#') ? (
          <a key={index} href={part.href} className={className}>
            <InlineContent parts={part.children} />
          </a>
        ) : (
          <Link key={index} href={part.href} className={className}>
            <InlineContent parts={part.children} />
          </Link>
        );
      }
    }
  });
}

const HEADING_CLASS = {
  1: 'text-3xl font-semibold tracking-tight',
  2: 'mt-12 scroll-mt-6 border-b border-border pb-2 text-xl font-semibold tracking-tight',
  3: 'mt-8 scroll-mt-6 text-base font-semibold',
} as const;

export function Markdown({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-4 text-[0.9375rem] leading-relaxed text-foreground/85">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading': {
            const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3';
            return (
              <Tag
                key={index}
                id={block.id}
                className={`${HEADING_CLASS[block.level]} text-foreground`}
              >
                <InlineContent parts={block.children} />
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={index}>
                <InlineContent parts={block.children} />
              </p>
            );
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag
                key={index}
                className={`space-y-1.5 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
              >
                {block.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    <InlineContent parts={item} />
                  </li>
                ))}
              </Tag>
            );
          }
          case 'table':
            return (
              // A wide table scrolls sideways inside its own box; the page never does.
              <div key={index} className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      {block.head.map((cell, i) => (
                        <th key={i} scope="col" className="py-2 pr-4 font-semibold text-foreground">
                          <InlineContent parts={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, c) => (
                          <td key={c} className="py-2 pr-4 align-top">
                            <InlineContent parts={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'code':
            return (
              <pre
                key={index}
                className="overflow-x-auto rounded-lg bg-muted p-4 font-mono text-sm leading-[1.45] text-foreground"
              >
                {block.text}
              </pre>
            );
        }
      })}
    </div>
  );
}
