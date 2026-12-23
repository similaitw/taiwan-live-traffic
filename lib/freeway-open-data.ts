import { gunzipSync } from 'zlib';
import { XMLParser } from 'fast-xml-parser';
import { normalizeTdxFreewayTraffic, type NormalizedTrafficFlow } from '@/lib/traffic-flow';
import { joinFreewaySections, type FreewaySectionsResult } from '@/lib/traffic-sections';

/**
 * 高速公路局「交通資料庫」免金鑰開放資料（MOTC 2.0 格式 XML）。
 * 欄位與 TDX 相同（SectionID / TravelSpeed / CongestionLevel …），
 * 沒設定 TDX 金鑰時用它當國道壅塞程度的來源，不需申請、不產生費用。
 */
export const FREEWAY_OPEN_DATA_BASE = 'https://tisvcloud.freeway.gov.tw/history/motc20';
const LIVE_TRAFFIC_URL = `${FREEWAY_OPEN_DATA_BASE}/LiveTraffic.xml`;
const SECTION_URL = `${FREEWAY_OPEN_DATA_BASE}/Section.xml`;
const SECTION_SHAPE_URL = `${FREEWAY_OPEN_DATA_BASE}/SectionShape.xml`;
const TIMEOUT_MS = 15_000;

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

/** XML 會長成 { LiveTraffics: { LiveTraffic: [...] } }；找出指定名稱的清單（單筆也轉成陣列）。 */
export function findXmlList(payload: unknown, containerKey: string, itemKey: string): unknown[] {
  const stack: unknown[] = [payload];
  let guard = 0;
  while (stack.length > 0 && guard < 5_000) {
    guard += 1;
    const record = asRecord(stack.pop());
    if (!record) continue;
    const container = record[containerKey];
    if (container !== undefined) {
      const inner = asRecord(container);
      return inner && itemKey in inner ? toArray(inner[itemKey]) : toArray(container);
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) stack.push(value);
    }
  }
  return [];
}

function findXmlValue(payload: unknown, key: string): string | undefined {
  const stack: unknown[] = [payload];
  let guard = 0;
  while (stack.length > 0 && guard < 200) {
    guard += 1;
    const record = asRecord(stack.pop());
    if (!record) continue;
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    for (const child of Object.values(record)) {
      if (child && typeof child === 'object' && !Array.isArray(child)) stack.push(child);
    }
  }
  return undefined;
}

export function parseFreewayXml(xml: string): unknown {
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
  });
  return parser.parse(xml);
}

/** fetch 失敗時把底層原因（例如憑證或連線錯誤代碼）帶出來，方便從 log 判斷。 */
export function describeFetchError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const record = cause as { code?: unknown; message?: unknown };
    const detail = [record.code, record.message].filter((value) => typeof value === 'string' && value).join(' ');
    if (detail) return `${error.message} (${detail})`;
  }
  return error.message;
}

export async function fetchFreewayOpenXml(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`${url}: ${describeFetchError(error)}`);
  }
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const isGzip = buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
  const xml = (isGzip ? gunzipSync(buffer) : buffer).toString('utf-8');
  return parseFreewayXml(xml);
}

export function normalizeFreewayOpenLiveTraffic(parsed: unknown): NormalizedTrafficFlow {
  const records = findXmlList(parsed, 'LiveTraffics', 'LiveTraffic');
  const updateTime = findXmlValue(parsed, 'UpdateTime');
  const result = normalizeTdxFreewayTraffic({ LiveTraffics: records, UpdateTime: updateTime });
  return {
    dataCollectTime: result.dataCollectTime,
    segments: result.segments.map((segment) => ({ ...segment, source: 'freeway-open-data' as const })),
  };
}

export function normalizeFreewayOpenSections(sectionsParsed: unknown, shapesParsed: unknown) {
  const sections = joinFreewaySections(
    { Sections: findXmlList(sectionsParsed, 'Sections', 'Section') },
    { SectionShapes: findXmlList(shapesParsed, 'SectionShapes', 'SectionShape') },
  );
  return sections.map((section) => ({ ...section, source: 'freeway-open-data' as const }));
}

export async function fetchFreewayOpenLiveTraffic(): Promise<NormalizedTrafficFlow> {
  return normalizeFreewayOpenLiveTraffic(await fetchFreewayOpenXml(LIVE_TRAFFIC_URL));
}

export async function fetchFreewayOpenSections(): Promise<FreewaySectionsResult> {
  const [sectionResult, shapeResult] = await Promise.allSettled([
    fetchFreewayOpenXml(SECTION_URL),
    fetchFreewayOpenXml(SECTION_SHAPE_URL),
  ]);
  if (sectionResult.status === 'rejected' && shapeResult.status === 'rejected') {
    throw new Error(`Freeway open data sections failed: ${String(sectionResult.reason)}; ${String(shapeResult.reason)}`);
  }
  const warnings: string[] = [];
  if (sectionResult.status === 'rejected') warnings.push(`Section metadata unavailable: ${String(sectionResult.reason)}`);
  if (shapeResult.status === 'rejected') warnings.push(`Section shape unavailable: ${String(shapeResult.reason)}`);
  return {
    sections: normalizeFreewayOpenSections(
      sectionResult.status === 'fulfilled' ? sectionResult.value : {},
      shapeResult.status === 'fulfilled' ? shapeResult.value : {},
    ),
    warnings,
  };
}
