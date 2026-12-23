import { getCache, setCache } from '@/lib/cache';
import type { AirQualityResponse, AirQualityStation } from '@/types/air-quality';
export { aqiLevel } from '@/lib/air-quality-level';

/**
 * 環境部環境資料開放平臺「空氣品質指標(AQI)」aqx_p_432。
 * 需要免費申請的 API Key（環境變數 MOENV_API_KEY，只在伺服器端使用）。
 */
const AQI_URL = 'https://data.moenv.gov.tw/api/v2/aqx_p_432';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() && value.trim() !== '-') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function num(value: unknown): number | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function hasMoenvApiKey(): boolean {
  return Boolean(process.env.MOENV_API_KEY);
}

/** 環境部時間格式 "2026/12/23 08:00:00"（台灣時間）轉成 ISO。 */
export function moenvTimeToIso(value?: string): string | undefined {
  if (!value) return undefined;
  const match = value.match(/^(\d{4})[/-](\d{2})[/-](\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return value;
  const [, y, m, d, hh, mm, ss] = match;
  return `${y}-${m}-${d}T${hh}:${mm}:${ss ?? '00'}+08:00`;
}

export function normalizeMoenvAqi(payload: unknown): AirQualityStation[] {
  const root = asRecord(payload);
  const records = Array.isArray(payload) ? payload : Array.isArray(root?.records) ? root!.records as unknown[] : [];
  const stations: AirQualityStation[] = [];
  for (const value of records) {
    const record = asRecord(value);
    if (!record) continue;
    const name = text(record.sitename);
    const lat = num(record.latitude);
    const lng = num(record.longitude);
    if (!name || lat === undefined || lng === undefined) continue;
    stations.push({
      id: text(record.siteid) ?? name,
      name,
      county: text(record.county),
      lat,
      lng,
      aqi: num(record.aqi),
      status: text(record.status),
      pollutant: text(record.pollutant),
      pm25: num(record['pm2.5']),
      pm10: num(record.pm10),
      publishedAt: moenvTimeToIso(text(record.publishtime)),
      source: 'moenv',
    });
  }
  return stations;
}

export async function fetchMoenvAqi(): Promise<AirQualityStation[]> {
  const apiKey = process.env.MOENV_API_KEY;
  if (!apiKey) throw new Error('MOENV_API_KEY is not configured');
  const url = new URL(AQI_URL);
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('limit', '1000');
  url.searchParams.set('format', 'JSON');
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`MOENV AQI HTTP ${response.status}`);
  return normalizeMoenvAqi(await response.json());
}

const AQI_CACHE_KEY = 'moenv:aqi';
const AQI_CACHE_TTL_MS = 15 * 60 * 1000;

function payload(status: AirQualityResponse['source']['status'], stations: AirQualityStation[], error?: string): AirQualityResponse {
  const publishedAt = stations.map((station) => station.publishedAt).filter(Boolean).sort().at(-1);
  return {
    enabled: status === 'ok',
    stations,
    source: {
      provider: '環境部',
      dataset: 'aqx_p_432',
      status,
      fetchedAt: new Date().toISOString(),
      ...(publishedAt ? { publishedAt } : {}),
      ...(error ? { error } : {}),
    },
  };
}

export async function getAirQualityResponse(): Promise<AirQualityResponse> {
  if (!hasMoenvApiKey()) return payload('disabled', [], 'MOENV_API_KEY is not configured');
  const cached = getCache<AirQualityResponse>(AQI_CACHE_KEY);
  if (cached) return cached;
  try {
    const response = payload('ok', await fetchMoenvAqi());
    setCache(AQI_CACHE_KEY, response, AQI_CACHE_TTL_MS);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown MOENV error';
    console.error('[air-quality API] MOENV source failed:', message);
    return payload('error', [], message);
  }
}

