# BizTru Offline Lab

A self-contained React + TypeScript diagnostic module for browser-visible offline infrastructure. Uses React Router v6+, Tailwind CSS and lucide-react. It does not add a backend, alter databases, clear caches, or perform destructive tests.

## 1. Install

Copy this folder into `src/Command/OfflineLab` (or another source location). Ensure the project already has:

- `react`, `react-dom`
- `react-router-dom` v6+
- `lucide-react`
- Tailwind CSS configured to scan `.tsx` files in this folder

No new dependency is required if these are already installed.

## 2. Mount in the protected Command routes

In `src/router/command.router.tsx`, add:

```tsx
import { OfflineLabRouter } from "../Command/OfflineLab/OfflineLabRouter";
```

Inside the existing protected `<Route element={<PlatformAuthGuard><CommandShell /></PlatformAuthGuard>}>` children, add:

```tsx
<Route path="offline-lab/*" element={<OfflineLabRouter />} />
```

This inherits the existing CommandShell and outer platform authentication guard. Add a permission guard around this route if your platform authorization model requires a dedicated diagnostic permission. Do not expose it publicly.

## 3. Connect BizTru's actual SQLite registry

The browser probes work without an adapter. SQLite-specific status deliberately remains `unknown` until your application supplies authoritative values from its own registry. Register the adapter once after your SQLite registry is initialized, for example in the module that owns the registry:

```tsx
import { registerBizTruOfflineDiagnostics } from "../Command/OfflineLab/register";

registerBizTruOfflineDiagnostics({
  getSqliteDiagnostics: async () => {
    // Replace these illustrative property names with your real registry API.
    const state = sqliteRegistry.getDiagnostics();
    return {
      initialized: state.initialized,
      databaseIds: state.databaseIds,
      activeDatabaseId: state.activeDatabaseId,
      engine: state.engine,
      version: state.version,
      vfs: state.vfs,
      opfsAvailable: state.opfsDbAvailable,
      workerReady: state.workerReady,
      lastError: state.lastError,
      details: state.details,
    };
  },
  getWorkerDiagnostics: async () => workerRegistry.getDiagnostics(),
  getRecentEvents: async () => offlineEventBuffer.getRecent(100),
  runSelfTest: async () => offlineDiagnostics.runSelfTest(),
});
```

`sqliteRegistry`, `workerRegistry`, `offlineEventBuffer`, and `offlineDiagnostics` above are placeholders for your actual existing services. Do not paste them literally unless those APIs exist. Map the real registry output to the documented return shape. The adapter methods are optional.

## 4. Adapter contract

```ts
interface BizTruDiagnosticsAdapter {
  getSqliteDiagnostics?: () => SqliteDiagnostics | Promise<SqliteDiagnostics>;
  getWorkerDiagnostics?: () => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  getRecentEvents?: () => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  runSelfTest?: () => Record<string, unknown> | Promise<Record<string, unknown>>;
}
```

`opfsAvailable` must mean the SQLite OpfsDb/VFS path is actually registered and available, not merely that `navigator.storage.getDirectory()` works. `vfs` should report the VFS selected for the active database. Never report a healthy state based only on API presence.

## 5. Routes

- `/command/offline-lab`
- `/command/offline-lab/runtime`
- `/command/offline-lab/database`
- `/command/offline-lab/storage`
- `/command/offline-lab/workers`
- `/command/offline-lab/service-worker`
- `/command/offline-lab/network`
- `/command/offline-lab/caches`
- `/command/offline-lab/requests`
- `/command/offline-lab/events`

## 6. Production notes

- Keep the route behind platform authentication and preferably a dedicated permission such as `platform.diagnostics.read`.
- Consider gating the route behind a deployment feature flag if diagnostics should not be available to all platform operators.
- Diagnostic reports may contain URLs, user-agent details, cache paths and internal error strings. Restrict report access and redact tokens, query secrets, tenant data and customer data before adding richer adapter events.
- Browser resource timing is not a complete request log. For full fetch/XHR failure telemetry, instrument your own API client and expose a redacted event buffer through `getRecentEvents`.
- `navigator.onLine` is only a connectivity hint; it does not verify that your API origin is reachable.
- This module observes the browser execution environment. It cannot inspect Windows processes, arbitrary local files, installed programs, CPU utilization, or OS-level services from a normal web page.
- OPFS directory access does not prove SQLite OpfsDb VFS registration. Confirm that through the SQLite adapter.
- This module performs read-only observation. It intentionally does not clear caches, delete databases, terminate workers, or mutate local records.
