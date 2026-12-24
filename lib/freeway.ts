import { gunzipSync } from 'zlib';
import { XMLParser } from 'fast-xml-parser';
import type { Camera } from '@/types/camera';
import { normalizeCamera } from '@/lib/camera-normalizer';
import { parseAllowedCameraUrl } from '@/lib/camera-proxy-security';
import { describeFetchError } from '@/lib/freeway-open-data';
import { getTdxAccessToken, hasTdxCredentials } from '@/lib/tdx-auth';

const CCTV_INFO_URL = 'https://tisvcloud.freeway.gov.tw/cctv_info.xml.gz';
const STREAM_BASE = 'https://cctvs.freeway.gov.tw/live-view/mjpg/video.cgi?camera=';

interface RawCCTV {
  CCTV_ID: string;
  PositionLon: number;
  PositionLat: number;
  RoadName?: string;
  LocationMile?: string | number;
  RoadDirection?: string;
  AuthorityCode?: string;
  [key: string]: unknown;
}

const MOTC20_CCTV_URL = 'https://tisvcloud.freeway.gov.tw/history/motc20/CCTV.xml';

function textOf(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return textOf(record.Zh_tw) ?? textOf(record.Name) ?? textOf(record['#text']);
  }
  return undefined;
}

function allowedUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    return parseAllowedCameraUrl(value).toString();
  } catch {
    return undefined;
  }
}

const DIRECTION_LABEL: Record<string, string> = { N: '北向', S: '南向', E: '東向', W: '西向' };

/** 高公局 MOTC 2.0 格式（history/motc20/CCTV.xml）轉成 Camera；欄位與 TDX 相同。 */
export function normalizeFreewayMotc20Cctv(items: unknown[]): Camera[] {
  const cameras: Camera[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = textOf(record.CCTVID);
    const lat = Number(record.PositionLat);
    const lng = Number(record.PositionLon);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) continue;
    const roadName = textOf(record.RoadName);
    const mileText = textOf(record.LocationMile);
    const directionCode = textOf(record.RoadDirection);
    // 只接受影像代理白名單內的網址；否則退回高公局標準串流位址。
    const videoUrl = allowedUrl(textOf(record.VideoStreamURL)) ?? `${STREAM_BASE}${id}`;
    cameras.push(normalizeCamera({
      id: `freeway-${id}`,
      name: roadName ? `${roadName}${mileText ? ` ${mileText}` : ''}` : id,
      type: 'freeway' as const,
      lat,
      lng,
      streamUrl: videoUrl,
      snapshotUrl: allowedUrl(textOf(record.VideoImageURL)),
      road: roadName,
      provider: '高速公路局',
      mile: mileText,
      direction: directionCode ? DIRECTION_LABEL[directionCode] ?? directionCode : undefined,
    }));
  }
  return cameras;
}

async function fetchMotc20FreewayCameras(): Promise<Camera[]> {
  const res = await fetch(MOTC20_CCTV_URL, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
  if (!res.ok) throw new Error(`motc20 CCTV HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const isGzip = buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const xml = (isGzip ? gunzipSync(buf) : buf).toString('utf-8');
  const parsed = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true }).parse(xml);
  const list = parsed?.CCTVList?.CCTVs?.CCTV ?? parsed?.CCTVs?.CCTV ?? [];
  return normalizeFreewayMotc20Cctv(Array.isArray(list) ? list : [list]);
}

const TDX_FREEWAY_CCTV_URL = 'https://tdx.transportdata.tw/api/basic/v2/Road/Traffic/CCTV/Freeway?$format=JSON';

/** TDX 的國道 CCTV 欄位與 MOTC 2.0 相同；回傳格式可能是 { CCTVs: [...] } 或陣列。 */
export function normalizeTdxFreewayCctv(payload: unknown): Camera[] {
  const record = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as Record<string, unknown> : null;
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.CCTVs) ? record!.CCTVs as unknown[] : [];
  return normalizeFreewayMotc20Cctv(list);
}

async function fetchTdxFreewayCameras(): Promise<Camera[]> {
  const token = await getTdxAccessToken();
  const res = await fetch(TDX_FREEWAY_CCTV_URL, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`TDX freeway CCTV HTTP ${res.status}`);
  return normalizeTdxFreewayCctv(await res.json());
}

export async function fetchFreewayCameras(): Promise<Camera[]> {
  // 高公局主機不接受國外連線；有 TDX 金鑰時優先用 TDX（可從 Vercel 連線）。
  if (hasTdxCredentials()) {
    try {
      const cameras = await fetchTdxFreewayCameras();
      if (cameras.length > 0) {
        console.log(`[freeway] TDX fetched ${cameras.length} cameras`);
        return cameras;
      }
      console.warn('[freeway] TDX returned 0 cameras, trying freeway open data');
    } catch (error) {
      console.warn('[freeway] TDX error:', describeFetchError(error), ', trying freeway open data');
    }
  }
  try {
    const cameras = await fetchMotc20FreewayCameras();
    if (cameras.length > 0) {
      console.log(`[freeway] motc20 fetched ${cameras.length} cameras`);
      return cameras;
    }
    console.warn('[freeway] motc20 returned 0 cameras, trying cctv_info.xml.gz');
  } catch (error) {
    console.warn('[freeway] motc20 error:', describeFetchError(error), ', trying cctv_info.xml.gz');
  }
  return fetchLegacyFreewayCameras();
}

async function fetchLegacyFreewayCameras(): Promise<Camera[]> {
  try {
    const res = await fetch(CCTV_INFO_URL, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.warn(`[freeway] fetch failed: ${res.status}, returning empty list`);
      return [];
    }

    const buf = Buffer.from(await res.arrayBuffer());
    const xml = gunzipSync(buf).toString('utf-8');

    const parser = new XMLParser({
      ignoreAttributes: false,
      parseAttributeValue: true,
      parseTagValue: true,
    });
    const parsed = parser.parse(xml);

    const items: RawCCTV[] = parsed?.CCTVInfo?.CCTV ?? [];
    const list = Array.isArray(items) ? items : [items];

    const result = list
      .filter((c) => c.PositionLat && c.PositionLon)
      .map((c) => normalizeCamera({
        id: `freeway-${c.CCTV_ID}`,
        name: c.RoadName
          ? `${c.RoadName}${c.LocationMile ? ` ${c.LocationMile}K` : ''}`
          : c.CCTV_ID,
        type: 'freeway' as const,
        lat: Number(c.PositionLat),
        lng: Number(c.PositionLon),
        streamUrl: `${STREAM_BASE}${c.CCTV_ID}`,
        road: c.RoadName,
        provider: c.AuthorityCode || '高速公路局',
        mile: c.LocationMile,
        direction: c.RoadDirection,
      }));

    console.log(`[freeway] fetched ${result.length} cameras`);
    return result;
  } catch (error) {
    console.warn(`[freeway] error:`, describeFetchError(error), ', returning empty list');
    return [];
  }
}
