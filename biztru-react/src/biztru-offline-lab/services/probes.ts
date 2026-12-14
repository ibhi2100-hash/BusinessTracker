import type { CacheInfo, DiagnosticCheck, LabSnapshot, ResourceInfo, WorkerInfo, SqliteDiagnostics } from '../types/diagnostics';

const now = () => new Date().toISOString();
const check = (id: string, label: string, status: DiagnosticCheck['status'], detail: string, value?: DiagnosticCheck['value']): DiagnosticCheck => ({ id, label, status, detail, value, checkedAt: now() });

async function probeStorage(): Promise<DiagnosticCheck[]> {
  const out: DiagnosticCheck[] = [];
  const storage = navigator.storage;
  if (!storage?.estimate) out.push(check('storage-estimate', 'Storage estimate API', 'warning', 'StorageManager.estimate() is not available.'));
  else {
    try { const e = await storage.estimate(); const usage = e.usage ?? 0; const quota = e.quota ?? 0; out.push(check('storage-estimate', 'Origin storage', 'healthy', `${(usage / 1048576).toFixed(1)} MB used of ${(quota / 1048576).toFixed(1)} MB estimated quota.`, usage)); }
    catch (err) { out.push(check('storage-estimate', 'Origin storage', 'error', String(err))); }
  }
  if (storage?.persisted) {
    try { const persisted = await storage.persisted(); out.push(check('storage-persisted', 'Persistent storage grant', persisted ? 'healthy' : 'warning', persisted ? 'The browser has granted persistent storage.' : 'Storage is currently best-effort and may be evicted.', persisted)); }
    catch (err) { out.push(check('storage-persisted', 'Persistent storage grant', 'error', String(err))); }
  } else out.push(check('storage-persisted', 'Persistent storage grant', 'unknown', 'Persistence status API is unavailable.'));
  const opfs = typeof storage?.getDirectory === 'function';
  if (opfs) {
    try { await storage.getDirectory!(); out.push(check('opfs', 'Origin Private File System', 'healthy', 'navigator.storage.getDirectory() succeeded. This confirms OPFS access, not SQLite OpfsDb VFS registration.', true)); }
    catch (err) { out.push(check('opfs', 'Origin Private File System', 'error', `OPFS access failed: ${String(err)}`, false)); }
  } else out.push(check('opfs', 'Origin Private File System', 'error', 'navigator.storage.getDirectory() is unavailable.', false));
  return out;
}

async function probeCaches(): Promise<CacheInfo[]> {
  if (!('caches' in window)) return [];
  const names = await caches.keys();
  return Promise.all(names.map(async name => { const cache = await caches.open(name); const reqs = await cache.keys(); return { name, urls: reqs.map(r => r.url) }; }));
}

function probeResources(): ResourceInfo[] {
  return performance.getEntriesByType('resource').map((entry: PerformanceEntry) => {
    const e = entry as PerformanceResourceTiming;
    return { name: e.name, type: e.initiatorType, duration: Math.round(e.duration), size: e.transferSize ?? 0, startTime: Math.round(e.startTime) };
  }).sort((a, b) => b.startTime - a.startTime).slice(0, 300);
}

function probeWorkers(): WorkerInfo[] {
  return [
    { type: 'Dedicated Worker', supported: typeof Worker !== 'undefined', detail: typeof Worker !== 'undefined' ? 'Worker constructor is available.' : 'Worker API unavailable.' },
    { type: 'Shared Worker', supported: typeof SharedWorker !== 'undefined', detail: typeof SharedWorker !== 'undefined' ? 'SharedWorker constructor is available.' : 'SharedWorker API unavailable.' },
    { type: 'Service Worker', supported: 'serviceWorker' in navigator, detail: 'serviceWorker' in navigator ? 'Service Worker API is available.' : 'Service Worker API unavailable.' },
    { type: 'WebAssembly', supported: typeof WebAssembly !== 'undefined', detail: typeof WebAssembly !== 'undefined' ? 'WebAssembly API is available.' : 'WebAssembly API unavailable.' },
    { type: 'SharedArrayBuffer', supported: typeof SharedArrayBuffer !== 'undefined', detail: typeof SharedArrayBuffer !== 'undefined' ? 'SharedArrayBuffer is available.' : 'SharedArrayBuffer is unavailable; check cross-origin isolation and browser policy.' },
  ];
}

export async function captureSnapshot(): Promise<LabSnapshot> {
  const checks: DiagnosticCheck[] = [];
  checks.push(check('secure-context', 'Secure context', window.isSecureContext ? 'healthy' : 'error', window.isSecureContext ? 'Secure context; required by several offline APIs.' : 'Not a secure context. Use HTTPS or localhost.', window.isSecureContext));
  checks.push(check('online', 'Network state', navigator.onLine ? 'healthy' : 'warning', navigator.onLine ? 'Browser currently reports online.' : 'Browser currently reports offline.', navigator.onLine));
  checks.push(check('isolation', 'Cross-origin isolation', window.crossOriginIsolated ? 'healthy' : 'warning', window.crossOriginIsolated ? 'crossOriginIsolated is true.' : 'crossOriginIsolated is false; SharedArrayBuffer-based paths may be unavailable.', window.crossOriginIsolated));
  checks.push(check('idb', 'IndexedDB', 'indexedDB' in window ? 'healthy' : 'error', 'indexedDB' in window ? 'IndexedDB API is available.' : 'IndexedDB API unavailable.'));
  checks.push(...await probeStorage());

  let registrations: readonly ServiceWorkerRegistration[] = [];
  if ('serviceWorker' in navigator) {
    try { registrations = await navigator.serviceWorker.getRegistrations(); checks.push(check('sw-registration', 'Service Worker registrations', registrations.length ? 'healthy' : 'warning', `${registrations.length} registration(s) found.`, registrations.length)); }
    catch (err) { checks.push(check('sw-registration', 'Service Worker registrations', 'error', String(err))); }
  } else checks.push(check('sw-registration', 'Service Worker registrations', 'error', 'Service Worker API unavailable.'));

  let sqlite: SqliteDiagnostics | null = null; let adapterWorkers: Array<Record<string, unknown>> = []; let events: Array<Record<string, unknown>> = []; let selfTest: Record<string, unknown> | null = null;
  const adapter = window.__BIZTRU_OFFLINE_DIAGNOSTICS__;
  if (adapter?.getSqliteDiagnostics) { try { sqlite = await adapter.getSqliteDiagnostics(); checks.push(check('sqlite-adapter', 'SQLite adapter', 'healthy', 'BizTru diagnostics adapter responded.')); } catch (err) { checks.push(check('sqlite-adapter', 'SQLite adapter', 'error', String(err))); } }
  else checks.push(check('sqlite-adapter', 'SQLite adapter', 'unknown', 'No BizTru SQLite diagnostics adapter registered. SQLite health cannot be inferred from browser APIs.'));
  if (sqlite) {
    checks.push(check('sqlite-init', 'SQLite initialization', sqlite.initialized ? 'healthy' : 'error', sqlite.initialized ? 'Adapter reports SQLite initialized.' : 'Adapter reports SQLite not initialized.', !!sqlite.initialized));
    checks.push(check('sqlite-worker', 'SQLite worker', sqlite.workerReady ? 'healthy' : 'warning', sqlite.workerReady ? 'Adapter reports worker ready.' : 'Worker readiness not confirmed.', !!sqlite.workerReady));
    checks.push(check('sqlite-vfs', 'SQLite persistence VFS', sqlite.opfsAvailable ? 'healthy' : 'error', sqlite.vfs ? `Configured VFS: ${sqlite.vfs}. OPFS VFS availability: ${!!sqlite.opfsAvailable}.` : 'VFS information not supplied by adapter.', sqlite.vfs ?? null));
    if (sqlite.lastError) checks.push(check('sqlite-error', 'Last SQLite error', 'error', sqlite.lastError));
  }
  if (adapter?.getWorkerDiagnostics) { try { adapterWorkers = await adapter.getWorkerDiagnostics(); } catch (err) { checks.push(check('adapter-workers', 'BizTru worker registry', 'error', String(err))); } }
  if (adapter?.getRecentEvents) { try { events = await adapter.getRecentEvents(); } catch { /* optional telemetry */ } }
  if (adapter?.runSelfTest) { try { selfTest = await adapter.runSelfTest(); } catch (err) { selfTest = { error: String(err) }; } }

  let cachesList: CacheInfo[] = [];
  try { cachesList = await probeCaches(); } catch (err) { checks.push(check('cache-storage', 'Cache Storage', 'error', String(err))); }
  const env: Record<string, string | number | boolean | null> = {
    userAgent: navigator.userAgent, platform: navigator.platform, language: navigator.language,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null, deviceMemoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    maxTouchPoints: navigator.maxTouchPoints, viewport: `${window.innerWidth} × ${window.innerHeight}`,
    visibility: document.visibilityState, online: navigator.onLine, secureContext: window.isSecureContext,
    crossOriginIsolated: window.crossOriginIsolated, serviceWorkerController: !!navigator.serviceWorker?.controller,
    controllerScript: navigator.serviceWorker?.controller?.scriptURL ?? null,
    serviceWorkerRegistrations: registrations.length,
  };
  return { capturedAt: now(), checks, caches: cachesList, resources: probeResources(), workers: probeWorkers(), sqlite, adapterWorkers, events, selfTest, environment: env };
}
