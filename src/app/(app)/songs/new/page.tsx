import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { requireMember } from '@/features/members';
import { AddSongFlow } from '@/features/songs/components/add-song-flow';

export const metadata: Metadata = { title: 'Add a song' };
export const dynamic = 'force-dynamic';

export default async function AddSongPage() {
  const { actor } = await requireMember();
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: '/songs', label: 'Songbook' }}
        title="Add a song"
        description="Paste a chords link, search, or add it by hand. If the song already exists you will be asked before anything is added."
      />
      <AddSongFlow isAdmin={actor.role === 'admin'} />
    </div>
  );
}
