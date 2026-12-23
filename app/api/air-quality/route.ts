import { NextResponse } from 'next/server';
import { getAirQualityResponse } from '@/lib/air-quality';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await getAirQualityResponse());
}
