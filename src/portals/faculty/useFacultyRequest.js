import { useEffect, useRef, useState } from 'react';

export function useFacultyRequest(load, cacheKey) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const previousKeyRef = useRef(cacheKey);
  const [dataKey, setDataKey] = useState(cacheKey);

  useEffect(() => {
    let active = true;
    if (previousKeyRef.current !== cacheKey) {
      previousKeyRef.current = cacheKey;
      setData(null);
    }
    setLoading(true);
    setError(null);
    Promise.resolve()
      .then(load)
      .then((result) => {
        if (active) {
          setData(result);
          setDataKey(cacheKey);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cacheKey, revision]);

  return {
    data: dataKey === cacheKey ? data : null,
    error,
    loading,
    retry: () => setRevision((value) => value + 1),
  };
}
