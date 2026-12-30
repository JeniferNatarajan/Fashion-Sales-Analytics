import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../lib/api.js';

/**
 * Fetch JSON from the FashionPulse API and keep the previous payload while a
 * new request is in flight (so filter changes don't flash empty layouts).
 */
export function useApiQuery(path, params = {}, { enabled = true } = {}) {
  const key = JSON.stringify(params);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    apiGet(path, JSON.parse(key))
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, key, enabled, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  return { data, loading, error, reload };
}

export default useApiQuery;
