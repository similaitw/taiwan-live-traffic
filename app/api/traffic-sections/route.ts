import { NextResponse } from 'next/server';
import { getCache, setCache } from '@/lib/cache';
import { hasTdxCredentials } from '@/lib/tdx-auth';
import { fetchTdxFreewaySections } from '@/lib/traffic-sections';
import { fetchFreewayOpenSections } from '@/lib/freeway-open-data';
import type { TrafficSectionsResponse } from '@/types/traffic-section';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_KEY = 'traffic-sections:freeway';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const OPEN_CACHE_KEY = 'traffic-sections:freeway:open-data';

function payload(
  status: TrafficSectionsResponse['source']['status'],
  enabled: boolean,
  sections: TrafficSectionsResponse['sections'] = [],
  options: { warnings?: string[]; error?: string; provider?: TrafficSectionsResponse['source']['provider'] } = {},
): TrafficSectionsResponse {
  return {
    enabled,
    sections,
    source: {
      provider: options.provider ?? 'TDX',
      status,
      fetchedAt: new Date().toISOString(),
      ...(options.warnings?.length ? { warnings: options.warnings } : {}),
      ...(options.error ? { error: options.error } : {}),
    },
  };
}

export async function GET() {
  if (!hasTdxCredentials()) {
    // 沒有 TDX 金鑰時，改用高公局免金鑰開放資料的路段與線形。
    const cachedOpen = getCache<TrafficSectionsResponse>(OPEN_CACHE_KEY);
    if (cachedOpen) return NextResponse.json(cachedOpen);
    try {
      const result = await fetchFreewayOpenSections();
      const response = payload(result.warnings.length ? 'partial' : 'ok', true, result.sections, { warnings: result.warnings, provider: '高公局' });
      setCache(OPEN_CACHE_KEY, response, CACHE_TTL_MS);
      return NextResponse.json(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown freeway open data error';
      console.error('[traffic-sections API] freeway open data failed:', message);
      return NextResponse.json(payload('error', true, [], { error: message, provider: '高公局' }));
    }
  }

  const cached = getCache<TrafficSectionsResponse>(CACHE_KEY);
  if (cached) return NextResponse.json(cached);

  try {
    const result = await fetchTdxFreewaySections();
    const response = payload(
      result.warnings.length ? 'partial' : 'ok',
      true,
      result.sections,
      { warnings: result.warnings },
    );
    setCache(CACHE_KEY, response, CACHE_TTL_MS);
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown TDX error';
    console.error('[traffic-sections API] TDX source failed:', message);
    return NextResponse.json(payload('error', true, [], { error: message }));
  }
}
