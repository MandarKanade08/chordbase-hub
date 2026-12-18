import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/forms/action-form';
import { EmptyState } from '@/components/layout/empty-state';
import { PageHeader, Section } from '@/components/layout/page-header';
import { LIMITS } from '@/config/app';
import { getServiceCtx, requireMember } from '@/features/members';
import { listPlaylists } from '@/features/playlists';
import { createPlaylistAction } from '@/features/playlists/actions';

export const metadata: Metadata = { title: 'Playlists' };
export const dynamic = 'force-dynamic';

export default async function PlaylistsPage() {
  await requireMember();
  const lists = await listPlaylists(await getServiceCtx());
  const full = lists.length >= LIMITS.maxPlaylistsPerMember;

  return (
    <div className="space-y-8">
      <PageHeader
        title="My playlists"
        description="Your own lists of songs from the Songbook, for practice or your own gigs. Only you can see them."
      />

      {lists.length === 0 ? (
        <EmptyState title="No playlists yet">
          Name your first one below, then add songs to it from the Songbook.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {lists.map((list) => (
            <li key={list.id}>
              <Link
                href={`/playlists/${list.id}`}
                className="-mx-2 flex min-h-14 items-center justify-between gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-muted"
              >
                <span className="min-w-0 truncate font-medium">{list.name}</span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {list.songCount === 0
                    ? 'No songs yet'
                    : `${list.songCount} song${list.songCount === 1 ? '' : 's'}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Section title="New playlist" id="new-playlist">
        {full ? (
          <p className="text-sm text-muted-foreground">
            You have {LIMITS.maxPlaylistsPerMember} playlists, the most one member can have. Delete
            one to make room.
          </p>
        ) : (
          <ActionForm
            row
            className="max-w-md"
            action={createPlaylistAction}
            submitLabel="Create"
            pendingLabel="Creating…"
            fields={[{ name: 'name', label: 'Name', placeholder: 'e.g. Practice this week' }]}
          />
        )}
      </Section>
    </div>
  );
}
