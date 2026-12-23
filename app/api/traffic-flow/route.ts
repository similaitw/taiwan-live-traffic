import { NextResponse } from 'next/server';
import { getCache, setCache } from '@/lib/cache';
import { hasTdxCredentials } from '@/lib/tdx-auth';
import { fetchTdxFreewayTraffic } from '@/lib/traffic-flow';
import { fetchFreewayOpenLiveTraffic } from '@/lib/freeway-open-data';
import type { TrafficFlowResponse } from '@/types/traffic-flow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_KEY = 'traffic-flow:freeway';
const CACHE_TTL_MS = 60_000;
const OPEN_CACHE_KEY = 'traffic-flow:freeway:open-data';

function payload(
  status: TrafficFlowResponse['source']['status'],
  enabled: boolean,
  segments: TrafficFlowResponse['segments'] = [],
  options: { dataCollectTime?: string; error?: string; provider?: TrafficFlowResponse['source']['provider'] } = {},
): TrafficFlowResponse {
  return {
    enabled,
    segments,
    source: {
      provider: options.provider ?? 'TDX',
      status,
      fetchedAt: new Date().toISOString(),
      ...(options.dataCollectTime ? { dataCollectTime: options.dataCollectTime } : {}),
      ...(options.error ? { error: options.error } : {}),
    },
  };
}

export async function GET() {
  if (!hasTdxCredentials()) {
    // 沒有 TDX 金鑰時，改用高公局免金鑰開放資料（國道路段旅行速度／壅塞程度）。
    const cachedOpen = getCache<TrafficFlowResponse>(OPEN_CACHE_KEY);
    if (cachedOpen) return NextResponse.json(cachedOpen);
    try {
      const result = await fetchFreewayOpenLiveTraffic();
      const response = payload('ok', true, result.segments, { dataCollectTime: result.dataCollectTime, provider: '高公局' });
      setCache(OPEN_CACHE_KEY, response, CACHE_TTL_MS);
      return NextResponse.json(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown freeway open data error';
      console.error('[traffic-flow API] freeway open data failed:', message);
      return NextResponse.json(payload('error', true, [], { error: message, provider: '高公局' }));
    }
  }

  const cached = getCache<TrafficFlowResponse>(CACHE_KEY);
  if (cached) return NextResponse.json(cached);

  try {
    const result = await fetchTdxFreewayTraffic();
    const response = payload('ok', true, result.segments, {
      dataCollectTime: result.dataCollectTime,
    });
    setCache(CACHE_KEY, response, CACHE_TTL_MS);
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown TDX error';
    console.error('[traffic-flow API] TDX source failed:', message);
    return NextResponse.json(payload('error', true, [], { error: message }));
  }
}
