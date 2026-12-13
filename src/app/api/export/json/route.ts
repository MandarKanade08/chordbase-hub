import { getServiceCtx } from '@/features/members';
import { exportJson } from '@/lib/backup/export';
import { exportFileName, statusFor } from '@/lib/backup/http';
import { logUnexpected } from '@/lib/log';

// Admin only (BR-12.1). Generated on demand, never stored or cached (BR-12.2).
export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await getServiceCtx();
  try {
    const data = await exportJson(ctx);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFileName('export', 'json', ctx.clock.now())}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const { status, message } = statusFor(error);
    if (status === 500) logUnexpected('export json')(error);
    return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
