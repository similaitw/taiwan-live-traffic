'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Camera } from '@/types/camera';
import type { CameraDrivingContext } from '@/lib/driving-context';

const REFRESH_MS = 5 * 60 * 1000;

interface DrivingContextResponse {
  contexts?: Record<string, CameraDrivingContext>;
  sources?: Partial<Record<'air' | 'rain' | 'traffic', string>>;
}

/** 一次替整份清單向伺服器要附近的空品／雨量／路況，每 5 分鐘更新。 */
export function useDrivingContext(cameras: Camera[], enabled = true) {
  const [contexts, setContexts] = useState<Record<string, CameraDrivingContext>>({});
  const [sources, setSources] = useState<DrivingContextResponse['sources']>({});
  const key = useMemo(() => cameras.map((camera) => camera.id).join(','), [cameras]);

  useEffect(() => {
    if (!enabled || cameras.length === 0) return;
    let cancelled = false;
    const points = cameras.slice(0, 60).map((camera) => ({
      id: camera.id,
      lat: camera.lat,
      lng: camera.lng,
      type: camera.type,
      direction: camera.direction,
    }));
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('/api/driving-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ points }),
      })
        .then((response) => (response.ok ? response.json() as Promise<DrivingContextResponse> : null))
        .then((data) => {
          if (cancelled || !data) return;
          setContexts(data.contexts ?? {});
          setSources(data.sources ?? {});
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  return { contexts, sources };
}
