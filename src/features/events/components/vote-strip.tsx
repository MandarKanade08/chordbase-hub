'use client';

import { Minus, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useActionState } from 'react';
import { initials } from '@/components/layout/avatar';
import { INITIAL_FORM_STATE } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { castVoteAction } from '../actions';
import type { VoteSummary } from '../service';

const CHOICES = [
  { value: 'interested', label: 'Interested', Icon: ThumbsUp },
  { value: 'not_interested', label: 'Not interested', Icon: ThumbsDown },
] as const;

const VOTE_WORDS = {
  interested: 'interested',
  not_interested: 'not interested',
} as const;

/**
 * Who is interested (FR-04). Information only: nothing else in the app reads these votes.
 * The two buttons carry the totals and set the caller's own vote; pressing the chosen one again
 * clears it. Every active member has a chip showing how they voted.
 */
export function VoteStrip({
  itemId,
  songTitle,
  votes,
}: {
  itemId: string;
  songTitle: string;
  votes: VoteSummary;
}) {
  const [state, action, pending] = useActionState(castVoteAction, INITIAL_FORM_STATE);
  const counts = { interested: votes.interested, not_interested: votes.notInterested };

  return (
    // `contents`: the parts below are laid out by the parent row, so on a phone the buttons can
    // share a line with the row's controls while the member chips drop to the next one.
    <div className="contents">
      <form action={action} className="order-1 flex items-center gap-1">
        <input type="hidden" name="setlistItemId" value={itemId} />
        {CHOICES.map(({ value, label, Icon }) => {
          const mine = votes.mine === value;
          return (
            <button
              key={value}
              type="submit"
              name="value"
              value={mine ? 'clear' : value}
              disabled={!votes.open || pending}
              aria-pressed={mine}
              aria-label={`${label} in ${songTitle}: ${counts[value]}${mine ? ' (your vote, press to clear)' : ''}`}
              title={votes.open ? (mine ? `${label} (your vote)` : label) : 'Voting is closed'}
              className={cn(
                'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm tabular-nums transition-colors disabled:cursor-default md:min-h-8 md:min-w-0',
                mine
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground enabled:hover:bg-muted enabled:hover:text-foreground',
                pending && 'opacity-60',
              )}
            >
              <Icon aria-hidden className={cn('size-4', mine && 'fill-current')} />
              {counts[value]}
            </button>
          );
        })}
      </form>

      <div className="order-3 flex flex-wrap items-center gap-x-3 gap-y-1 md:order-2">
        <ul className="flex flex-wrap items-center gap-1" aria-label={`Votes for ${songTitle}`}>
          {votes.members.map((member) => {
            const Icon =
              member.value === 'interested'
                ? ThumbsUp
                : member.value === 'not_interested'
                  ? ThumbsDown
                  : Minus;
            return (
              <li
                key={member.userId}
                title={`${member.name}: ${member.value ? VOTE_WORDS[member.value] : 'not voted'}`}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-[0.6875rem] font-medium',
                  member.value ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <span aria-hidden>{initials(member.name)}</span>
                <Icon aria-hidden className="size-3" />
                <span className="sr-only">
                  {member.name}: {member.value ? VOTE_WORDS[member.value] : 'not voted'}
                </span>
              </li>
            );
          })}
        </ul>
        {/* On a phone the chips already say who has not voted; the words stay for screen readers. */}
        {votes.notVoted > 0 && (
          <p className="text-xs text-muted-foreground max-md:sr-only">{votes.notVoted} not voted</p>
        )}
        {!votes.open && <p className="text-xs text-muted-foreground">Voting closed</p>}
      </div>
      {state.error && (
        <p role="alert" className="order-5 w-full text-sm text-danger">
          {state.error}
        </p>
      )}
    </div>
  );
}
