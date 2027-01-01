import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler } from 'react-native';

const EMPTY: ReadonlySet<string> = new Set();

export function useLibrarySelection(scope = '') {
  const [state, setState] = useState({ scope, keys: EMPTY });
  const keys = state.scope === scope ? state.keys : EMPTY;
  const active = keys.size > 0;
  const clear = useCallback(() => setState({ scope, keys: EMPTY }), [scope]);
  const toggle = (key: string) => setState((previous) => {
    const next = new Set(previous.scope === scope ? previous.keys : EMPTY);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return { scope, keys: next };
  });

  useFocusEffect(useCallback(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { clear(); return true; });
    return () => sub.remove();
  }, [active, clear]));

  const selectAll = (items: string[]) => setState((previous) => ({
    scope,
    keys: new Set([...(previous.scope === scope ? previous.keys : EMPTY), ...items]),
  }));

  return { keys, active, clear, toggle, selectAll };
}
