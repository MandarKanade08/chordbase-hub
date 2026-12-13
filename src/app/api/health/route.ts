import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkHealth } from '@/lib/health';

// Never cache: this must reflect the database right now.
export const dynamic = 'force-dynamic';

export async function GET() {
  const report = await checkHealth(getDb, (error) =>
    // Server log only; the response never includes error detail.
    console.error(
      'health: database check failed:',
      error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error',
    ),
  );
  return NextResponse.json(report, {
    status: report.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
