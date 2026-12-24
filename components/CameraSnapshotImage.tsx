'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Camera } from '@/types/camera';
import { cameraSnapshotSource } from '@/lib/camera-image';

interface Props {
  camera: Camera;
  bucket?: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  loading?: 'lazy' | 'eager';
  onLoad?: () => void;
  onError?: () => void;
}

const CAPTURE_POLL_MS = 400;
const CAPTURE_TIMEOUT_MS = 10_000;

/**
 * 監視器快照。一般來源走伺服器代理；國道（直接載入的 MJPEG 串流）
 * 取到第一張畫面就畫到 canvas 並關掉串流，避免手機一直耗流量。
 */
export default function CameraSnapshotImage({ camera, bucket, alt, className, style, loading, onLoad, onError }: Props) {
  const source = cameraSnapshotSource(camera, bucket);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [captured, setCaptured] = useState(false);
  const doneRef = useRef(false);
  const lastSrcRef = useRef<string | null>(null);
  const onLoadRef = useRef(onLoad);
  const onErrorRef = useRef(onError);
  onLoadRef.current = onLoad;
  onErrorRef.current = onError;

  const directSrc = source?.direct ? source.src : null;

  useEffect(() => {
    if (!directSrc) return;
    doneRef.current = false;
    // 換了監視器才清掉舊畫面；同一支定時更新時保留上一張，直到新畫面畫好。
    if (lastSrcRef.current !== directSrc) setCaptured(false);
    lastSrcRef.current = directSrc;
    const img = imgRef.current;
    if (!img) return;

    const finish = (ok: boolean) => {
      if (doneRef.current) return;
      doneRef.current = true;
      window.clearInterval(poll);
      window.clearTimeout(timeout);
      if (ok) onLoadRef.current?.();
      else onErrorRef.current?.();
    };

    const capture = () => {
      if (doneRef.current || !img.naturalWidth) return;
      const canvas = canvasRef.current;
      try {
        if (canvas) {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          canvas.getContext('2d')?.drawImage(img, 0, 0);
          setCaptured(true);
          img.removeAttribute('src'); // 關掉 MJPEG 串流
        }
      } catch {
        // 畫不上去就保留串流畫面。
      }
      finish(true);
    };

    const poll = window.setInterval(capture, CAPTURE_POLL_MS);
    const timeout = window.setTimeout(() => finish(Boolean(img.naturalWidth)), CAPTURE_TIMEOUT_MS);
    img.addEventListener('load', capture);
    const handleError = () => finish(false);
    img.addEventListener('error', handleError);
    img.src = directSrc;

    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timeout);
      img.removeEventListener('load', capture);
      img.removeEventListener('error', handleError);
      img.removeAttribute('src');
    };
  }, [directSrc, bucket]);

  if (!source) return null;

  if (!source.direct) {
    return (
      <img
        src={source.src}
        alt={alt ?? camera.name}
        className={className}
        style={style}
        loading={loading}
        onLoad={onLoad}
        onError={onError}
      />
    );
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={alt ?? camera.name}
        className={className}
        style={{ ...style, display: captured ? undefined : 'none' }}
      />
      <img
        ref={imgRef}
        alt={alt ?? camera.name}
        className={className}
        style={{ ...style, display: captured ? 'none' : undefined }}
        referrerPolicy="no-referrer"
      />
    </>
  );
}
