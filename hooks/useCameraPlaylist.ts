'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  PLAYLIST_STORAGE_KEY,
  addPlaylistIds,
  movePlaylistId,
  normalizePlaylistIds,
  togglePlaylistId,
} from '@/lib/camera-playlist';

function readStoredIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PLAYLIST_STORAGE_KEY);
    return raw ? normalizePlaylistIds(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeStoredIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage may be unavailable (private mode, quota, or browser policy).
  }
}

/** 自選監視器清單，只存在這台裝置的瀏覽器（不需資料庫、不產生費用）。 */
export function useCameraPlaylist() {
  const [playlistIds, setPlaylistIds] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPlaylistIds(readStoredIds());
    setHydrated(true);
  }, []);

  const update = useCallback((updater: (current: string[]) => string[]) => {
    setPlaylistIds((current) => {
      const next = updater(current);
      if (next !== current) writeStoredIds(next);
      return next;
    });
  }, []);

  const togglePlaylist = useCallback((id: string) => update((current) => togglePlaylistId(current, id)), [update]);
  const addManyToPlaylist = useCallback((ids: string[]) => update((current) => addPlaylistIds(current, ids)), [update]);
  const movePlaylist = useCallback((id: string, offset: number) => update((current) => movePlaylistId(current, id, offset)), [update]);
  const removeFromPlaylist = useCallback((id: string) => update((current) => current.filter((item) => item !== id)), [update]);
  const replacePlaylist = useCallback((ids: string[]) => update(() => normalizePlaylistIds(ids)), [update]);
  const clearPlaylist = useCallback(() => update(() => []), [update]);

  return {
    playlistIds,
    hydrated,
    togglePlaylist,
    addManyToPlaylist,
    movePlaylist,
    removeFromPlaylist,
    replacePlaylist,
    clearPlaylist,
  };
}
