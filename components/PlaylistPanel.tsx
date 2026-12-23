'use client';

import { useEffect, useState } from 'react';
import type { Camera } from '@/types/camera';
import { PLAYLIST_MAX, playlistSnapshotUrl } from '@/lib/camera-playlist';

interface Props {
  open: boolean;
  cameras: Camera[];
  missingCount: number;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  onClose: () => void;
  onMove: (id: string, offset: number) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onStart: (index: number) => void;
  onShare: () => Promise<boolean>;
  /** 目前路線／道路沿線的監視器，可一鍵整批加入。 */
  suggestion?: { label: string; ids: string[] } | null;
  onAddSuggestion?: (ids: string[]) => void;
}

function cameraMeta(camera: Camera): string {
  return [camera.road, camera.direction, camera.mile !== undefined ? `${camera.mile}K` : undefined]
    .filter(Boolean)
    .join(' · ');
}

export default function PlaylistPanel({
  open,
  cameras,
  missingCount,
  selectionMode,
  onToggleSelectionMode,
  onClose,
  onMove,
  onRemove,
  onClear,
  onStart,
  onShare,
  suggestion,
  onAddSuggestion,
}: Props) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'done' | 'error'>('idle');

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      setShareState('idle');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose, open]);

  if (!open) return null;

  const handleShare = async () => {
    const ok = await onShare();
    setShareState(ok ? 'done' : 'error');
    window.setTimeout(() => setShareState('idle'), 2500);
  };

  return (
    <section
      className="fixed inset-x-0 bottom-0 z-[9000] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:inset-x-auto md:right-4 md:top-4 md:bottom-4 md:w-[380px] md:px-0 md:pb-0"
      aria-label="我的監視器清單"
    >
      <div
        className="flex max-h-[78vh] flex-col overflow-hidden rounded-t-2xl rounded-b-xl md:h-full md:max-h-none md:rounded-2xl"
        style={{
          background: 'var(--panel-bg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 -18px 50px var(--shadow-strong)',
          backdropFilter: 'blur(18px)',
        }}
      >
        <div className="flex items-center gap-2 px-4 pt-3 pb-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-black" style={{ color: 'var(--text-primary)' }}>我的監視器清單</h2>
            <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {cameras.length} 支 · 最多 {PLAYLIST_MAX} 支 · 只存在這台裝置
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉清單"
            className="h-9 w-9 rounded-full text-lg leading-none"
            style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)' }}
          >
            ×
          </button>
        </div>

        <div className="flex flex-wrap gap-2 px-4 py-2">
          <button
            type="button"
            onClick={onToggleSelectionMode}
            aria-pressed={selectionMode}
            className="flex-1 rounded-xl px-3 py-2 text-xs font-black"
            style={{
              background: selectionMode ? 'var(--accent-provincial)' : 'var(--surface-soft)',
              color: selectionMode ? '#fff' : 'var(--text-secondary)',
              border: `1px solid ${selectionMode ? 'transparent' : 'var(--border-subtle)'}`,
            }}
          >
            {selectionMode ? '✓ 點選模式開啟中' : '＋ 到地圖點選監視器'}
          </button>
          {suggestion && suggestion.ids.length > 0 && onAddSuggestion && (
            <button
              type="button"
              onClick={() => onAddSuggestion(suggestion.ids)}
              className="flex-1 rounded-xl px-3 py-2 text-xs font-black"
              style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
              title={suggestion.label}
            >
              ＋ 整條沿線 {suggestion.ids.length} 支
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          {cameras.length === 0 ? (
            <div className="rounded-xl px-4 py-6 text-center text-xs leading-relaxed" style={{ color: 'var(--text-secondary)', background: 'var(--surface-soft)' }}>
              還沒有選監視器。<br />
              按「到地圖點選監視器」，再在地圖上點想看的點，<br />
              點一下加入、再點一下移除，會照點選順序編號。<br />
              也可以在清單卡片或監視器資訊裡按「＋清單」。
            </div>
          ) : (
            <ol className="space-y-1.5" aria-label="清單順序">
              {cameras.map((camera, index) => {
                const thumb = playlistSnapshotUrl(camera);
                return (
                  <li
                    key={camera.id}
                    className="flex items-center gap-2 rounded-xl p-1.5"
                    style={{ background: 'var(--surface-soft)', border: '1px solid var(--border-subtle)' }}
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-black"
                      style={{ background: 'var(--accent-freeway)', color: '#fff' }}
                    >
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStart(index)}
                      className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg"
                      style={{ background: 'var(--bg-secondary)' }}
                      aria-label={`從第 ${index + 1} 支開始瀏覽：${camera.name}`}
                    >
                      {thumb && <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />}
                    </button>
                    <button type="button" onClick={() => onStart(index)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-xs font-bold" style={{ color: 'var(--text-primary)' }}>{camera.name}</span>
                      <span className="block truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>{cameraMeta(camera) || camera.id}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onMove(camera.id, -1)}
                        disabled={index === 0}
                        aria-label={`${camera.name} 往前移`}
                        className="h-8 w-8 rounded-lg text-xs font-black disabled:opacity-25"
                        style={{ background: 'var(--panel-bg)', color: 'var(--text-secondary)' }}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => onMove(camera.id, 1)}
                        disabled={index === cameras.length - 1}
                        aria-label={`${camera.name} 往後移`}
                        className="h-8 w-8 rounded-lg text-xs font-black disabled:opacity-25"
                        style={{ background: 'var(--panel-bg)', color: 'var(--text-secondary)' }}
                      >
                        ▼
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(camera.id)}
                        aria-label={`從清單移除 ${camera.name}`}
                        className="h-8 w-8 rounded-lg text-sm font-black"
                        style={{ background: 'var(--panel-bg)', color: 'var(--accent-pink)' }}
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {missingCount > 0 && (
            <p className="mt-2 px-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              另有 {missingCount} 支監視器目前來源沒有資料，暫時不顯示。
            </p>
          )}
        </div>

        <div className="flex gap-2 px-3 pt-2 pb-3" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          {confirmClear ? (
            <>
              <button
                type="button"
                onClick={() => { onClear(); setConfirmClear(false); }}
                className="flex-1 rounded-xl py-2.5 text-xs font-black"
                style={{ background: 'var(--accent-pink)', color: '#fff' }}
              >
                確定清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="flex-1 rounded-xl py-2.5 text-xs font-bold"
                style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)' }}
              >
                取消
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={cameras.length === 0}
                className="rounded-xl px-3 py-2.5 text-xs font-bold disabled:opacity-30"
                style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)' }}
              >
                清空
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={cameras.length === 0}
                className="rounded-xl px-3 py-2.5 text-xs font-bold disabled:opacity-30"
                style={{ background: 'var(--surface-soft)', color: 'var(--text-secondary)' }}
              >
                {shareState === 'done' ? '已複製連結' : shareState === 'error' ? '無法分享' : '分享'}
              </button>
              <button
                type="button"
                onClick={() => onStart(0)}
                disabled={cameras.length === 0}
                className="flex-1 rounded-xl py-2.5 text-sm font-black disabled:opacity-30"
                style={{ background: 'var(--accent-freeway)', color: '#fff', boxShadow: '0 0 18px rgba(59,130,246,0.25)' }}
              >
                ▶ 依序瀏覽
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
