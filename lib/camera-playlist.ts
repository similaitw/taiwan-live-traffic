import type { Camera } from '@/types/camera';

/** 自選監視器清單：純函式，方便測試；儲存與 UI 在 hooks / components。 */

export const PLAYLIST_MAX = 60;
export const PLAYLIST_STORAGE_KEY = 'taiwan-live-traffic:playlist:v1';

const ID_PATTERN = /^[^,\s<>"'`]{1,120}$/;

export function normalizePlaylistIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || !ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= PLAYLIST_MAX) break;
  }
  return result;
}

/** URL `list=` 參數：以逗號分隔的監視器 id。 */
export function parsePlaylistParam(value?: string | null): string[] {
  if (!value) return [];
  return normalizePlaylistIds(value.split(','));
}

export function serializePlaylistParam(ids: string[]): string | null {
  const normalized = normalizePlaylistIds(ids);
  return normalized.length > 0 ? normalized.join(',') : null;
}

export function togglePlaylistId(ids: string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id);
  if (ids.length >= PLAYLIST_MAX) return ids;
  return [...ids, id];
}

export function addPlaylistIds(ids: string[], additions: string[]): string[] {
  return normalizePlaylistIds([...ids, ...additions]);
}

export function movePlaylistId(ids: string[], id: string, offset: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const to = Math.max(0, Math.min(ids.length - 1, from + offset));
  if (to === from) return ids;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** 依清單順序找出對應的 Camera；已下架或找不到的 id 會略過。 */
export function resolvePlaylistCameras(ids: string[], cameras: Camera[]): Camera[] {
  if (ids.length === 0 || cameras.length === 0) return [];
  const byId = new Map(cameras.map((camera) => [camera.id, camera] as const));
  const result: Camera[] = [];
  for (const id of ids) {
    const camera = byId.get(id);
    if (camera) result.push(camera);
  }
  return result;
}

/** 每 30 秒換一次的參數，讓瀏覽器重抓快照；伺服器端快取仍以來源網址為準，不會多打上游。 */
export function snapshotRefreshBucket(now = Date.now(), intervalMs = 30_000): string {
  return String(Math.floor(now / intervalMs));
}

export function playlistSnapshotUrl(camera: Camera, bucket?: string): string | null {
  const source = camera.snapshotUrl || camera.streamUrl;
  if (!source) return null;
  const refresh = bucket ? `&r=${encodeURIComponent(bucket)}` : '';
  return `/api/proxy/snapshot?url=${encodeURIComponent(source)}&t=${encodeURIComponent(camera.id)}${refresh}`;
}
