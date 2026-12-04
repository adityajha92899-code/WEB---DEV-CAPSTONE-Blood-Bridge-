import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useStore } from './store.jsx';

// Fetch `path`, and refetch whenever the server pushes a change (live alerts).
export function useLive(path) {
  const { tick } = useStore();
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const load = useCallback(() => api.get(path)
    .then((data) => setState({ data, error: '', loading: false }))
    .catch((e) => setState((s) => ({ ...s, error: e.message, loading: false }))), [path]);
  useEffect(() => { load(); }, [load, tick]);
  return { ...state, reload: load };
}
