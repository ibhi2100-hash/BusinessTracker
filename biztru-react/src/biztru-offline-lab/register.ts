import type { BizTruDiagnosticsAdapter } from './types/diagnostics';
/** Register once during application bootstrap, after the SQLite registry is created. */
export function registerBizTruOfflineDiagnostics(adapter: BizTruDiagnosticsAdapter) {
  window.__BIZTRU_OFFLINE_DIAGNOSTICS__ = adapter;
  return () => { if (window.__BIZTRU_OFFLINE_DIAGNOSTICS__ === adapter) delete window.__BIZTRU_OFFLINE_DIAGNOSTICS__; };
}
