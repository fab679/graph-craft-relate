/**
 * Unified analysis request/result envelope.
 * Used by the runner/worker and persisted (summary) in perspectives.
 */

export type AnalysisParams = Record<string, unknown>;

export interface AnalysisRequest {
  kind: string;
  ids: string[];
  edges: { id?: string; source: string; target: string; properties?: Record<string, string> }[];
  nodeCoords?: Record<string, [number, number]>;
  nodeTypes?: Record<string, string>;
  params: AnalysisParams;
}

export interface AnalysisResult {
  kind: string;
  params?: AnalysisParams;
  ok: boolean;
  /** Human-readable summary for UI/status */
  info?: string;
  /** Visual overlays */
  overlay?: { nodeColors?: Record<string, string>; nodeScale?: Record<string, number>; pathNodes?: string[]; pathEdges?: string[]; paths?: { nodes: string[]; edges: string[] }[]; wave?: { source: string; levels: Record<string, number> }; geoCircles?: { lat: number; lon: number; km: number }[] };
  /** Group results (components/communities/cycles/ego/ap etc.) */
  groups?: { name: string; description?: string; color: string; nodeIds: string[] }[];
  resultKind?: string | null;
  /** Per-node captions (e.g. top scores) */
  nodeStyles?: Record<string, { caption?: string }>;
  legendHeat?: boolean;
  /** Raw metrics/stats for explainability/persistence */
  stats?: Record<string, unknown>;
  limitations?: string[];
  error?: string;
  cancelled?: boolean;
  unsupported?: boolean;
}

export interface AnalysisSummary {
  kind: string;
  params?: AnalysisParams;
  info?: string;
  at?: number;
  stats?: Record<string, unknown>;
  limitations?: string[];
  result?: AnalysisResult;
}
