export interface AirQualityStation {
  id: string;
  name: string;
  county?: string;
  lat: number;
  lng: number;
  aqi?: number;
  status?: string;
  pollutant?: string;
  pm25?: number;
  pm10?: number;
  publishedAt?: string;
  source: 'moenv';
}

export interface AirQualityResponse {
  enabled: boolean;
  stations: AirQualityStation[];
  source: {
    provider: '環境部';
    dataset: 'aqx_p_432';
    status: 'ok' | 'disabled' | 'error';
    fetchedAt: string;
    publishedAt?: string;
    error?: string;
  };
}
