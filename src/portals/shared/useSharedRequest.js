import { useCallback, useEffect, useRef, useState } from 'react';

export function useSharedRequest(key, load, initialData = null) {
  const loadRef = useRef(load);
  const initialDataRef = useRef(initialData);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({ key, data: initialData, error: null, loading: true });
  loadRef.current = load;
  initialDataRef.current = initialData;

  useEffect(() => {
    let active = true;
    setState((previous) => ({
      key,
      data: previous.key === key ? previous.data : initialDataRef.current,
      error: null,
      loading: true,
    }));
    Promise.resolve()
      .then(() => loadRef.current())
      .then((data) => {
        if (active) setState({ key, data, error: null, loading: false });
      })
      .catch((error) => {
        if (active) setState((previous) => ({
          key,
          data: previous.key === key ? previous.data : initialDataRef.current,
          error,
          loading: false,
        }));
      });
    return () => { active = false; };
  }, [key, version]);

  const retry = useCallback(() => setVersion((previous) => previous + 1), []);
  const current = state.key === key;
  return {
    data: current ? state.data : initialData,
    error: current ? state.error : null,
    loading: !current || state.loading,
    retry,
  };
}
