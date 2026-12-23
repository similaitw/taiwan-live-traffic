import { getDistance } from '@/lib/geo';
import type { AirQualityStation } from '@/types/air-quality';
import type { RainfallStation } from '@/types/rainfall';
import type { TrafficFlowMapSegment } from '@/types/traffic-flow';

/** 每支監視器附近的駕駛參考資訊：空氣品質、雨量、國道路段車速／壅塞。 */

export interface DrivingContextPoint {
  id: string;
  lat: number;
  lng: number;
  type?: string;
  direction?: string;
}

export interface CameraDrivingContext {
  air?: { station: string; distanceKm: number; aqi?: number; status?: string; pm25?: number; publishedAt?: string };
  rain?: { station: string; distanceKm: number; past1Hr?: number; past24Hr?: number; observedAt?: string };
  traffic?: { section: string; road?: string; distanceM: number; speed?: number; congestionLevel?: number; dataCollectTime?: string };
}

export const AIR_MAX_KM = 25;
export const RAIN_MAX_KM = 15;
export const TRAFFIC_MAX_M = 800;
export const DRIVING_CONTEXT_MAX_POINTS = 60;

const DIRECTION_CODE: Record<string, string> = { 北: 'N', 南: 'S', 東: 'E', 西: 'W' };

function directionCode(value?: string): string | undefined {
  if (!value) return undefined;
  const upper = value.trim().toUpperCase();
  if (/^[NSEW]$/.test(upper)) return upper;
  const char = value.match(/[東西南北]/)?.[0];
  return char ? DIRECTION_CODE[char] : undefined;
}

function nearest<T extends { lat: number; lng: number }>(items: T[], lat: number, lng: number): { item: T; distance: number } | null {
  let best: { item: T; distance: number } | null = null;
  for (const item of items) {
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
    const distance = getDistance(lat, lng, item.lat, item.lng);
    if (!best || distance < best.distance) best = { item, distance };
  }
  return best;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function nearestSegment(segments: TrafficFlowMapSegment[], point: DrivingContextPoint) {
  const wanted = directionCode(point.direction);
  let best: { segment: TrafficFlowMapSegment; distance: number; directionMatch: boolean } | null = null;
  for (const segment of segments) {
    const segmentDirection = directionCode(segment.roadDirection);
    const directionMatch = !wanted || !segmentDirection || wanted === segmentDirection;
    for (const path of segment.paths) {
      for (const [lat, lng] of path) {
        // 粗略篩掉太遠的點，避免每個點都算球面距離。
        if (Math.abs(lat - point.lat) > 0.02 || Math.abs(lng - point.lng) > 0.02) continue;
        const distance = getDistance(point.lat, point.lng, lat, lng);
        if (distance > TRAFFIC_MAX_M) continue;
        const better = !best
          || (directionMatch && !best.directionMatch)
          || (directionMatch === best.directionMatch && distance < best.distance);
        if (better) best = { segment, distance, directionMatch };
      }
    }
  }
  return best;
}

export function computeDrivingContext(
  points: DrivingContextPoint[],
  sources: { airStations?: AirQualityStation[]; rainfallStations?: RainfallStation[]; flowSegments?: TrafficFlowMapSegment[] },
): Record<string, CameraDrivingContext> {
  const result: Record<string, CameraDrivingContext> = {};
  for (const point of points.slice(0, DRIVING_CONTEXT_MAX_POINTS)) {
    const context: CameraDrivingContext = {};

    const air = nearest(sources.airStations ?? [], point.lat, point.lng);
    if (air && air.distance <= AIR_MAX_KM * 1000) {
      context.air = {
        station: air.item.name,
        distanceKm: round1(air.distance / 1000),
        aqi: air.item.aqi,
        status: air.item.status,
        pm25: air.item.pm25,
        publishedAt: air.item.publishedAt,
      };
    }

    const rain = nearest(sources.rainfallStations ?? [], point.lat, point.lng);
    if (rain && rain.distance <= RAIN_MAX_KM * 1000) {
      context.rain = {
        station: rain.item.name,
        distanceKm: round1(rain.distance / 1000),
        past1Hr: rain.item.rainfall.past1Hr,
        past24Hr: rain.item.rainfall.past24Hr,
        observedAt: rain.item.observedAt,
      };
    }

    if (point.type === 'freeway' && sources.flowSegments?.length) {
      const segment = nearestSegment(sources.flowSegments, point);
      if (segment) {
        const s = segment.segment;
        context.traffic = {
          section: s.sectionName || [s.start, s.end].filter(Boolean).join('–') || s.sectionId,
          road: s.roadName,
          distanceM: Math.round(segment.distance),
          speed: s.travelSpeed,
          congestionLevel: s.congestionLevel,
          dataCollectTime: s.dataCollectTime,
        };
      }
    }

    result[point.id] = context;
  }
  return result;
}

export function normalizeContextPoints(value: unknown): DrivingContextPoint[] {
  if (!Array.isArray(value)) return [];
  const points: DrivingContextPoint[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.slice(0, 120) : '';
    const lat = Number(record.lat);
    const lng = Number(record.lng);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    points.push({
      id,
      lat,
      lng,
      type: typeof record.type === 'string' ? record.type.slice(0, 20) : undefined,
      direction: typeof record.direction === 'string' ? record.direction.slice(0, 20) : undefined,
    });
    if (points.length >= DRIVING_CONTEXT_MAX_POINTS) break;
  }
  return points;
}
