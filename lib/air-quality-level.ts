/** AQI 等級（環境部分級）。 */
export function aqiLevel(aqi?: number): { label: string; color: string } {
  if (aqi === undefined) return { label: '無資料', color: '#64748b' };
  if (aqi <= 50) return { label: '良好', color: '#22c55e' };
  if (aqi <= 100) return { label: '普通', color: '#eab308' };
  if (aqi <= 150) return { label: '對敏感族群不健康', color: '#f97316' };
  if (aqi <= 200) return { label: '對所有族群不健康', color: '#ef4444' };
  if (aqi <= 300) return { label: '非常不健康', color: '#a855f7' };
  return { label: '危害', color: '#7f1d1d' };
}
