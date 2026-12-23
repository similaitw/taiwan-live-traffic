import type { TrafficSectionPath } from '@/types/traffic-section';

export interface TrafficFlowSegment {
  sectionId: string;
  travelTime?: number;
  travelSpeed?: number;
  congestionLevelId?: number;
  congestionLevel?: number;
  dataCollectTime?: string;
  source: 'tdx' | 'freeway-open-data';
}

export interface TrafficFlowMapSegment extends TrafficFlowSegment {
  roadId?: string;
  roadName?: string;
  roadDirection?: string;
  sectionName?: string;
  start?: string;
  end?: string;
  paths: TrafficSectionPath[];
}

export interface TrafficFlowSourceStatus {
  provider: 'TDX' | '高公局';
  status: 'ok' | 'disabled' | 'error';
  fetchedAt: string;
  dataCollectTime?: string;
  error?: string;
}

export interface TrafficFlowResponse {
  enabled: boolean;
  segments: TrafficFlowSegment[];
  source: TrafficFlowSourceStatus;
}
