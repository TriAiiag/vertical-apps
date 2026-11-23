export const dynamic = 'force-dynamic';

import TrackOrderClient from './track-client';
import { redirect } from 'next/navigation';

export default async function TrackOrderPage({ searchParams }: {
  searchParams: Promise<{ phone?: string | string[] }>;
}) {
  if ((await searchParams).phone !== undefined) redirect('/track');
  return <TrackOrderClient />;
}
