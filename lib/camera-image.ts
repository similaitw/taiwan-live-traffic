import type { Camera } from '@/types/camera';

/**
 * 高公局影像主機（cctvs.freeway.gov.tw）不接受台灣以外的連線，
 * Vercel 主機在國外，所以國道影像改由使用者瀏覽器直接載入，不經 /api/proxy。
 * 只有這份清單上的主機會直接載入；其他一律走有白名單的代理。
 */
export const DIRECT_IMAGE_HOSTS = new Set(['cctvs.freeway.gov.tw']);

export function directCameraUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!DIRECT_IMAGE_HOSTS.has(url.hostname.toLowerCase())) return null;
    if (url.username || url.password) return null;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    url.protocol = 'https:';
    url.port = '';
    return url.toString();
  } catch {
    return null;
  }
}

export interface CameraImageSource {
  src: string;
  /** true：瀏覽器直接向官方主機載入（多半是 MJPEG 串流）。 */
  direct: boolean;
}

export function cameraSnapshotSource(camera: Camera, bucket?: string): CameraImageSource | null {
  const source = camera.snapshotUrl || camera.streamUrl;
  if (!source) return null;
  const direct = directCameraUrl(source);
  if (direct) return { src: direct, direct: true };
  const refresh = bucket ? `&r=${encodeURIComponent(bucket)}` : '';
  return {
    src: `/api/proxy/snapshot?url=${encodeURIComponent(source)}&t=${encodeURIComponent(camera.id)}${refresh}`,
    direct: false,
  };
}

export function cameraLiveSource(camera: Camera): CameraImageSource | null {
  if (!camera.streamUrl) return null;
  const direct = directCameraUrl(camera.streamUrl);
  if (direct) return { src: direct, direct: true };
  return { src: `/api/proxy/image?url=${encodeURIComponent(camera.streamUrl)}`, direct: false };
}
