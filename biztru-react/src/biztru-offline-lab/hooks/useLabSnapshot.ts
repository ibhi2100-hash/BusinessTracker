import { useCallback, useEffect, useState } from 'react';
import type { LabSnapshot } from '../types/diagnostics';
import { captureSnapshot } from '../services/probes';
export function useLabSnapshot(intervalMs = 15000) {
  const [snapshot, setSnapshot] = useState<LabSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => { try { setError(null); const next = await captureSnapshot(); setSnapshot(next); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setLoading(false); } }, []);
  useEffect(() => { void refresh(); const id = window.setInterval(() => void refresh(), intervalMs); const onChange = () => void refresh(); window.addEventListener('online', onChange); window.addEventListener('offline', onChange); navigator.serviceWorker?.addEventListener('controllerchange', onChange); return () => { window.clearInterval(id); window.removeEventListener('online', onChange); window.removeEventListener('offline', onChange); navigator.serviceWorker?.removeEventListener('controllerchange', onChange); }; }, [refresh, intervalMs]);
  return { snapshot, loading, error, refresh };
}
