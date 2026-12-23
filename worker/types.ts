/** Minimal Workers types, so the Worker needs no extra type package. */
export interface AnalyticsEngineDataPoint {
  blobs?: string[];
  doubles?: number[];
  indexes?: string[];
}

export interface AnalyticsEngineDataset {
  writeDataPoint(point: AnalyticsEngineDataPoint): void;
}

export interface Env {
  /** Workers Analytics Engine dataset "promptr_events". Write-only: Workers can't query it. */
  EVENTS?: AnalyticsEngineDataset;
  /** Optional extra allowed origins, comma-separated. The Worker's own origin is always allowed. */
  ALLOWED_ORIGINS?: string;
}
