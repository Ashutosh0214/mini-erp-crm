import { useCallback, useEffect, useState } from 'react';
import { errorMessage, session } from '../services/api';
import { cachedRead, clearReadCache, peekRead } from '../services/cache';

// Include every load input in the key. Inline callback identities do not trigger reads.
export function useResource<T>(load: () => Promise<T>, inputs: unknown[], { keepStale = true } = {}) {
  const key = JSON.stringify(['resource', session.token(), ...inputs]);
  const [state, setState] = useState<{ key: string; data?: T; error: string; loading: boolean }>(() => {
    const data = peekRead<T>(key, keepStale);
    return { key, data, error: '', loading: data === undefined };
  });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const cached = peekRead<T>(key, keepStale);
    setState(previous => {
      const data = cached ?? (keepStale && previous.key === key ? previous.data : undefined);
      return { key, data, error: '', loading: data === undefined };
    });
    cachedRead(key, load).then(data => {
      if (active) setState({ key, data, error: '', loading: false });
    }).catch(error => {
      if (active) setState(previous => ({ key, data: keepStale && previous.key === key ? previous.data : undefined, error: errorMessage(error), loading: false }));
    });
    return () => { active = false; };
  }, [key, version, keepStale]);
  const reload = useCallback(() => { clearReadCache(); setVersion(v => v + 1); }, []);
  // Do not display a previous ID/page while its replacement loads.
  const current = state.key === key ? state : { data: peekRead<T>(key, keepStale), error: '', loading: peekRead<T>(key, keepStale) === undefined };
  return { ...current, reload };
}
