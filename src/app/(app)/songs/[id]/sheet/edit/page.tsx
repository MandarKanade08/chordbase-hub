import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/layout/page-header';
import { getServiceCtx, requireMember } from '@/features/members';
import { getSongSheet } from '@/features/songs';
import { SheetEditor } from '@/features/songs/components/sheet-editor';
import { DomainError } from '@/lib/result';

export const metadata: Metadata = { title: 'Edit chord sheet' };
export const dynamic = 'force-dynamic';

export default async function EditSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireMember();
  let view;
  try {
    view = await getSongSheet(await getServiceCtx(), { songId: id });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
  const { song, sheet } = view;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: `/songs/${song.id}`, label: song.title }}
        title="Chord sheet"
        description={`${song.title}${song.artist ? ` · ${song.artist}` : ''}. Visible to your band only.`}
      />
      <SheetEditor
        songId={song.id}
        exists={sheet !== null}
        initial={{
          body: sheet?.body ?? '',
          // A new sheet starts in the song's preferred key; change it if the sheet is written in another.
          key: sheet ? (sheet.key ?? '') : (song.preferredKey ?? ''),
          capo: sheet?.capo ? String(sheet.capo) : '',
          tempo: sheet?.tempo ? String(sheet.tempo) : '',
          note: sheet?.note ?? '',
        }}
      />
    </div>
  );
}
