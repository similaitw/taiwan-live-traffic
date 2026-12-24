'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Camera } from '@/types/camera';
import { snapshotRefreshBucket } from '@/lib/camera-playlist';
import { cameraSnapshotSource } from '@/lib/camera-image';
import CameraSnapshotImage from './CameraSnapshotImage';
import { aqiLevel } from '@/lib/air-quality-level';
import { congestionLevelInfo } from '@/lib/congestion-level';
import type { CameraDrivingContext } from '@/lib/driving-context';
import { useDrivingContext } from '@/hooks/useDrivingContext';

const SPEEDS = [3000, 5000, 10000] as const;
const LAYOUT_KEY = 'taiwan-live-traffic:playlist-layout:v1';
const AUTOPLAY_KEY = 'taiwan-live-traffic:playlist-autoplay:v1';
const SPEED_KEY = 'taiwan-live-traffic:playlist-speed:v1';
const SWIPE_MIN_PX = 48;

type Layout = 'single' | 'all';

interface Props {
  cameras: Camera[];
  startIndex: number;
  onClose: () => void;
  onOpenLive: (camera: Camera) => void;
  onActiveChange?: (camera: Camera) => void;
}

function cameraMeta(camera: Camera): string {
  return [camera.road, camera.direction, camera.mile !== undefined ? `${camera.mile}K` : undefined]
    .filter(Boolean)
    .join(' · ');
}

function ContextChips({ context, compact = false }: { context?: CameraDrivingContext; compact?: boolean }) {
  if (!context) return null;
  const chips: Array<{ key: string; text: string; color: string; title: string }> = [];
  if (context.traffic) {
    const info = congestionLevelInfo(context.traffic.congestionLevel);
    chips.push({
      key: 'traffic',
      text: `${context.traffic.speed !== undefined ? `${Math.round(context.traffic.speed)} km/h ` : ''}${info.label}`,
      color: info.color,
      title: `附近國道路段：${[context.traffic.road, context.traffic.section].filter(Boolean).join(' ')}`,
    });
  }
  if (context.rain) {
    const amount = context.rain.past1Hr;
    chips.push({
      key: 'rain',
      text: amount === undefined ? '雨量 —' : amount > 0 ? `雨 ${amount} mm/h` : '無雨',
      color: amount && amount >= 10 ? '#f97316' : amount && amount > 0 ? '#38bdf8' : '#64748b',
      title: `雨量站：${context.rain.station}（${context.rain.distanceKm} km）`,
    });
  }
  if (context.air) {
    const level = aqiLevel(context.air.aqi);
    chips.push({
      key: 'air',
      text: `AQI ${context.air.aqi ?? '—'}${compact ? '' : ` ${context.air.status ?? level.label}`}`,
      color: level.color,
      title: `空品測站：${context.air.station}（${context.air.distanceKm} km）`,
    });
  }
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="附近駕駛參考資訊">
      {chips.map((chip) => (
        <span
          key={chip.key}
          title={chip.title}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ background: `${chip.color}22`, color: chip.color, border: `1px solid ${chip.color}55` }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: chip.color }} />
          {chip.text}
        </span>
      ))}
    </div>
  );
}

function contextSourceLine(context?: CameraDrivingContext): string | undefined {
  if (!context) return undefined;
  const parts = [
    context.traffic ? `路況：${[context.traffic.road, context.traffic.section].filter(Boolean).join(' ')}` : '',
    context.rain ? `雨量：${context.rain.station} ${context.rain.distanceKm}km` : '',
    context.air ? `空品：${context.air.station} ${context.air.distanceKm}km` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

function useRefreshBucket(): string {
  const [bucket, setBucket] = useState(() => snapshotRefreshBucket());
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setBucket(snapshotRefreshBucket());
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);
  return bucket;
}

function Snapshot({ camera, bucket, className }: { camera: Camera; bucket: string; className?: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const src = cameraSnapshotSource(camera, bucket)?.src;

  useEffect(() => {
    setState('loading');
  }, [camera.id]);

  if (!src) {
    return (
      <div className={`flex items-center justify-center text-xs ${className ?? ''}`} style={{ color: 'var(--text-muted)' }}>
        此監視器沒有快照來源
      </div>
    );
  }

  return (
    <div className={`relative ${className ?? ''}`}>
      {state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full" style={{ border: '2px solid var(--border-subtle)', borderTopColor: 'var(--accent-freeway)' }} />
        </div>
      )}
      {state === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          目前無法取得快照，可試試開直播
        </div>
      )}
      <CameraSnapshotImage
        camera={camera}
        bucket={bucket}
        alt={camera.name}
        loading="lazy"
        className="h-full w-full object-contain"
        style={{ opacity: state === 'error' ? 0 : 1 }}
        onLoad={() => setState('ready')}
        onError={() => setState('error')}
      />
    </div>
  );
}

export default function PlaylistViewer({ cameras, startIndex, onClose, onOpenLive, onActiveChange }: Props) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(startIndex, cameras.length - 1)));
  const [layout, setLayout] = useState<Layout>('single');
  const [autoplay, setAutoplay] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(5000);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const bucket = useRefreshBucket();
  const { contexts } = useDrivingContext(cameras);
  const total = cameras.length;
  const camera = cameras[index];

  useEffect(() => {
    try {
      const storedLayout = window.localStorage.getItem(LAYOUT_KEY);
      if (storedLayout === 'single' || storedLayout === 'all') setLayout(storedLayout);
      if (window.localStorage.getItem(AUTOPLAY_KEY) === '1') setAutoplay(true);
      const storedSpeed = Number(window.localStorage.getItem(SPEED_KEY));
      if (SPEEDS.includes(storedSpeed as (typeof SPEEDS)[number])) setSpeed(storedSpeed as (typeof SPEEDS)[number]);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, layout);
      window.localStorage.setItem(AUTOPLAY_KEY, autoplay ? '1' : '0');
      window.localStorage.setItem(SPEED_KEY, String(speed));
    } catch {}
  }, [autoplay, layout, speed]);

  useEffect(() => {
    if (index > total - 1) setIndex(Math.max(0, total - 1));
  }, [index, total]);

  useEffect(() => {
    if (camera) onActiveChange?.(camera);
  }, [camera, onActiveChange]);

  const go = useCallback((offset: number) => {
    setIndex((current) => {
      if (total === 0) return 0;
      return (current + offset + total) % total;
    });
  }, [total]);

  useEffect(() => {
    if (!autoplay || layout !== 'single' || total < 2) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') go(1);
    }, speed);
    return () => window.clearInterval(timer);
  }, [autoplay, go, layout, speed, total]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (layout !== 'single') return;
      if (event.key === 'ArrowRight') go(1);
      if (event.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [go, layout, onClose]);

  useEffect(() => {
    const strip = filmstripRef.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    active?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [index]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  if (!camera) return null;

  const pickLayout = (next: Layout) => setLayout(next);

  return (
    <div
      className="fixed inset-0 z-[99990] flex flex-col"
      style={{ background: 'var(--bg-primary)' }}
      role="dialog"
      aria-modal="true"
      aria-label="依序瀏覽我的監視器清單"
    >
      <header
        className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2"
        style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--panel-bg)' }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉瀏覽"
          className="h-9 w-9 shrink-0 rounded-full text-lg leading-none"
          style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)' }}
        >
          ×
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black" style={{ color: 'var(--text-primary)' }}>我的清單</div>
          <div className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {layout === 'single' ? `${index + 1} / ${total}` : `共 ${total} 支 · 每 30 秒更新`}
          </div>
        </div>
        <div className="flex shrink-0 rounded-full p-0.5" style={{ background: 'var(--surface-soft)' }} role="group" aria-label="瀏覽方式">
          {(['single', 'all'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => pickLayout(value)}
              aria-pressed={layout === value}
              className="rounded-full px-3 py-1.5 text-xs font-black"
              style={{
                background: layout === value ? 'var(--accent-freeway)' : 'transparent',
                color: layout === value ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {value === 'single' ? '單張' : '全部'}
            </button>
          ))}
        </div>
      </header>

      {layout === 'single' ? (
        <>
          <div
            className="relative min-h-0 flex-1 select-none"
            onTouchStart={(event) => {
              const touch = event.touches[0];
              touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
            }}
            onTouchEnd={(event) => {
              const start = touchStartRef.current;
              const touch = event.changedTouches[0];
              touchStartRef.current = null;
              if (!start || !touch) return;
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy)) return;
              setAutoplay(false);
              go(dx < 0 ? 1 : -1);
            }}
          >
            <Snapshot key={camera.id} camera={camera} bucket={bucket} className="h-full w-full" />
            <button
              type="button"
              onClick={() => { setAutoplay(false); go(-1); }}
              aria-label="上一支"
              className="absolute left-2 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full text-2xl font-black"
              style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => { setAutoplay(false); go(1); }}
              aria-label="下一支"
              className="absolute right-2 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full text-2xl font-black"
              style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}
            >
              ›
            </button>
            <span
              className="absolute left-3 top-3 rounded-full px-2.5 py-1 font-mono text-xs font-black"
              style={{ background: 'var(--accent-freeway)', color: '#fff' }}
            >
              {index + 1}
            </span>
          </div>

          <div
            className="shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            style={{ borderTop: '1px solid var(--border-subtle)', background: 'var(--panel-bg)' }}
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-black" style={{ color: 'var(--text-primary)' }}>{camera.name}</div>
                <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>{cameraMeta(camera) || camera.id}</div>
                <div className="mt-1.5"><ContextChips context={contexts[camera.id]} /></div>
                {contextSourceLine(contexts[camera.id]) && (
                  <div className="mt-1 truncate text-[9px]" style={{ color: 'var(--text-muted)' }}>{contextSourceLine(contexts[camera.id])}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => { setAutoplay(false); onOpenLive(camera); }}
                disabled={!camera.streamUrl}
                className="shrink-0 rounded-xl px-3 py-2 text-xs font-black disabled:opacity-30"
                style={{ background: 'var(--accent-freeway)', color: '#fff' }}
              >
                開直播
              </button>
            </div>

            <div className="mt-2 flex items-center gap-2 text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>
              <span>自動換下一支</span>
              <button
                type="button"
                role="switch"
                aria-checked={autoplay}
                aria-label="自動換下一支"
                onClick={() => setAutoplay((value) => !value)}
                disabled={total < 2}
                className="relative h-6 w-11 rounded-full transition-colors disabled:opacity-30"
                style={{ background: autoplay ? 'var(--accent-freeway)' : 'var(--surface-soft)' }}
              >
                <span className="absolute top-1 h-4 w-4 rounded-full bg-white transition-all" style={{ left: autoplay ? '24px' : '4px' }} />
              </button>
              <select
                aria-label="自動播放速度"
                value={speed}
                onChange={(event) => setSpeed(Number(event.target.value) as (typeof SPEEDS)[number])}
                className="h-8 rounded-lg bg-transparent px-1 text-[11px] font-bold outline-none"
                style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
              >
                <option value={3000} style={{ background: '#111827' }}>3秒</option>
                <option value={5000} style={{ background: '#111827' }}>5秒</option>
                <option value={10000} style={{ background: '#111827' }}>10秒</option>
              </select>
              <span className="ml-auto text-[10px]" style={{ color: 'var(--text-muted)' }}>左右滑動換台</span>
            </div>

            <div ref={filmstripRef} className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="清單順序">
              {cameras.map((item, itemIndex) => {
                const active = itemIndex === index;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { setAutoplay(false); setIndex(itemIndex); }}
                    aria-current={active ? 'true' : undefined}
                    title={item.name}
                    className="w-[84px] shrink-0 rounded-lg px-2 py-1.5 text-left"
                    style={{
                      background: active ? 'var(--accent-freeway)' : 'var(--surface-soft)',
                      color: active ? '#fff' : 'var(--text-secondary)',
                      border: `1px solid ${active ? 'transparent' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <span className="block font-mono text-[9px] opacity-75">{String(itemIndex + 1).padStart(2, '0')}</span>
                    <span className="block truncate text-[10px] font-black">{item.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <ol className="mx-auto grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {cameras.map((item, itemIndex) => (
              <li
                key={item.id}
                className="overflow-hidden rounded-xl"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => { setIndex(itemIndex); setLayout('single'); }}
                  className="block w-full text-left"
                  aria-label={`放大第 ${itemIndex + 1} 支：${item.name}`}
                >
                  <div className="relative aspect-video" style={{ background: 'var(--bg-secondary)' }}>
                    <Snapshot camera={item} bucket={bucket} className="h-full w-full" />
                    <span
                      className="absolute left-2 top-2 rounded-full px-2 py-0.5 font-mono text-[11px] font-black"
                      style={{ background: 'var(--accent-freeway)', color: '#fff' }}
                    >
                      {itemIndex + 1}
                    </span>
                  </div>
                  <div className="px-3 py-2">
                    <div className="truncate text-xs font-black" style={{ color: 'var(--text-primary)' }}>{item.name}</div>
                    <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>{cameraMeta(item) || item.id}</div>
                    <div className="mt-1.5"><ContextChips context={contexts[item.id]} compact /></div>
                  </div>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
