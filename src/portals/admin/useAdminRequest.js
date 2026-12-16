import { useEffect, useState } from 'react';

export function useAdminRequest(load, cacheKey) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    setLoading(true);
    Promise.resolve()
      .then(load)
      .then((result) => {
        if (active) setData(result);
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

  return { data, error, loading, retry: () => setRevision((value) => value + 1) };
}
