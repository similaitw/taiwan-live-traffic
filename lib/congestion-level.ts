/** 高公局／TDX 壅塞等級：1 順暢 … 5 極度壅塞；-99 資料異常。 */
export function congestionLevelInfo(level?: number): { label: string; color: string } {
  if (level === -99) return { label: '資料異常', color: '#64748b' };
  if (level === undefined || level === 0) return { label: '未知', color: '#64748b' };
  if (level === 1) return { label: '順暢', color: '#22c55e' };
  if (level === 2) return { label: '車多', color: '#eab308' };
  if (level === 3) return { label: '壅塞', color: '#f97316' };
  if (level === 4) return { label: '嚴重壅塞', color: '#ef4444' };
  return { label: '極度壅塞', color: '#991b1b' };
}
