export type CheckStatus = 'healthy' | 'warning' | 'error' | 'unknown';
export interface DiagnosticCheck { id: string; label: string; status: CheckStatus; detail: string; value?: string | number | boolean | null; checkedAt: string }
export interface CacheInfo { name: string; urls: string[] }
export interface ResourceInfo { name: string; type: string; duration: number; size: number; startTime: number }
export interface WorkerInfo { type: string; supported: boolean; detail: string }
export interface SqliteDiagnostics {
  initialized?: boolean; databaseIds?: string[]; activeDatabaseId?: string | null;
  engine?: string; version?: string; vfs?: string; opfsAvailable?: boolean;
  workerReady?: boolean; lastError?: string | null; details?: Record<string, unknown>;
}
export interface BizTruDiagnosticsAdapter {
  getSqliteDiagnostics?: () => SqliteDiagnostics | Promise<SqliteDiagnostics>;
  getWorkerDiagnostics?: () => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  getRecentEvents?: () => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  runSelfTest?: () => Record<string, unknown> | Promise<Record<string, unknown>>;
}
export interface LabSnapshot {
  capturedAt: string; checks: DiagnosticCheck[]; caches: CacheInfo[]; resources: ResourceInfo[];
  workers: WorkerInfo[]; sqlite: SqliteDiagnostics | null; adapterWorkers: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>; selfTest: Record<string, unknown> | null;
  environment: Record<string, string | number | boolean | null>;
}
declare global { interface Window { __BIZTRU_OFFLINE_DIAGNOSTICS__?: BizTruDiagnosticsAdapter } }
