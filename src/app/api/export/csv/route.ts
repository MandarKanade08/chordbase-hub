import type { NextRequest } from 'next/server';
import { getServiceCtx } from '@/features/members';
import { exportCsv, type CsvKind } from '@/lib/backup/export';
import { exportFileName, statusFor } from '@/lib/backup/http';
import { logUnexpected } from '@/lib/log';

// Admin only. `?kind=songs` (default) or `?kind=performances`.
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const kind: CsvKind =
    request.nextUrl.searchParams.get('kind') === 'performances' ? 'performances' : 'songs';
  const ctx = await getServiceCtx();
  try {
    const csv = await exportCsv(ctx, kind);
    return new Response(`﻿${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFileName(kind, 'csv', ctx.clock.now())}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const { status, message } = statusFor(error);
    if (status === 500) logUnexpected('export csv')(error);
    return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
