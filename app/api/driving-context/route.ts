import { NextRequest, NextResponse } from 'next/server';
import { getCache, setCache } from '@/lib/cache';
import { getAirQualityResponse } from '@/lib/air-quality';
import { fetchCwaRainfall } from '@/lib/cwa-rainfall';
import { computeDrivingContext, normalizeContextPoints } from '@/lib/driving-context';
import { fetchFreewayOpenLiveTraffic, fetchFreewayOpenSections } from '@/lib/freeway-open-data';
import { hasTdxCredentials } from '@/lib/tdx-auth';
import { fetchTdxFreewayTraffic } from '@/lib/traffic-flow';
import { fetchTdxFreewaySections } from '@/lib/traffic-sections';
import type { RainfallStation } from '@/types/rainfall';
import type { TrafficFlowMapSegment } from '@/types/traffic-flow';
import type { TrafficSection } from '@/types/traffic-section';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 16_000;
// 與 /api/rainfall 共用同一個快取，避免重複打 CWA。
const RAINFALL_CACHE_KEY = 'cwa:rainfall:O-A0002-001';
const RAINFALL_TTL_MS = 10 * 60 * 1000;
const FLOW_CACHE_KEY = 'driving-context:flow';
const FLOW_TTL_MS = 60_000;
const SECTIONS_CACHE_KEY = 'driving-context:sections';
const SECTIONS_TTL_MS = 6 * 60 * 60 * 1000;

type SourceStatus = 'ok' | 'disabled' | 'error' | 'skipped';

async function getRainfall(): Promise<RainfallStation[]> {
  const cached = getCache<RainfallStation[]>(RAINFALL_CACHE_KEY);
  if (cached) return cached;
  const stations = await fetchCwaRainfall();
  setCache(RAINFALL_CACHE_KEY, stations, RAINFALL_TTL_MS);
  return stations;
}

async function getSections(): Promise<TrafficSection[]> {
  const cached = getCache<TrafficSection[]>(SECTIONS_CACHE_KEY);
  if (cached) return cached;
  const result = hasTdxCredentials() ? await fetchTdxFreewaySections() : await fetchFreewayOpenSections();
  setCache(SECTIONS_CACHE_KEY, result.sections, SECTIONS_TTL_MS);
  return result.sections;
}

async function getFlowSegments(): Promise<TrafficFlowMapSegment[]> {
  const cached = getCache<TrafficFlowMapSegment[]>(FLOW_CACHE_KEY);
  if (cached) return cached;
  const [flow, sections] = await Promise.all([
    hasTdxCredentials() ? fetchTdxFreewayTraffic() : fetchFreewayOpenLiveTraffic(),
    getSections(),
  ]);
  const sectionById = new Map(sections.map((section) => [section.sectionId, section] as const));
  const segments = flow.segments
    .map((segment): TrafficFlowMapSegment | null => {
      const section = sectionById.get(segment.sectionId);
      if (!section || section.paths.length === 0) return null;
      return {
        ...segment,
        roadId: section.roadId,
        roadName: section.roadName,
        roadDirection: section.roadDirection,
        sectionName: section.sectionName,
        start: section.start,
        end: section.end,
        paths: section.paths,
      };
    })
    .filter((segment): segment is TrafficFlowMapSegment => segment !== null);
  setCache(FLOW_CACHE_KEY, segments, FLOW_TTL_MS);
  return segments;
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: 'Too many points' }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const points = normalizeContextPoints((body as { points?: unknown })?.points);
  if (points.length === 0) return NextResponse.json({ contexts: {}, sources: {} });

  const needsTraffic = points.some((point) => point.type === 'freeway');
  const [airResult, rainResult, flowResult] = await Promise.allSettled([
    getAirQualityResponse(),
    getRainfall(),
    needsTraffic ? getFlowSegments() : Promise.resolve<TrafficFlowMapSegment[]>([]),
  ]);

  const air = airResult.status === 'fulfilled' ? airResult.value : null;
  const sources: Record<'air' | 'rain' | 'traffic', SourceStatus> = {
    air: air ? (air.source.status === 'ok' ? 'ok' : air.source.status) : 'error',
    rain: rainResult.status === 'fulfilled' ? 'ok' : 'error',
    traffic: !needsTraffic ? 'skipped' : flowResult.status === 'fulfilled' ? 'ok' : 'error',
  };
  if (rainResult.status === 'rejected') console.error('[driving-context] rainfall failed:', String(rainResult.reason));
  if (flowResult.status === 'rejected') console.error('[driving-context] traffic failed:', String(flowResult.reason));

  const contexts = computeDrivingContext(points, {
    airStations: air?.stations ?? [],
    rainfallStations: rainResult.status === 'fulfilled' ? rainResult.value : [],
    flowSegments: flowResult.status === 'fulfilled' ? flowResult.value : [],
  });

  return NextResponse.json({ contexts, sources, generatedAt: new Date().toISOString() }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
