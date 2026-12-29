import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { requireMember } from '@/features/members';
import { BulkUpload } from '@/features/songs/components/bulk-upload';

export const metadata: Metadata = { title: 'Bulk upload' };
export const dynamic = 'force-dynamic';

export default async function BulkUploadPage() {
  const { actor } = await requireMember();
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: '/songs', label: 'Songbook' }}
        title="Bulk upload"
        description="Add many songs at once from a list. You check them on the next screen before anything is added."
      />
      <BulkUpload memberId={actor.userId} />
    </div>
  );
}
