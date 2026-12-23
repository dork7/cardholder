import { useApp } from '../app/AppProvider';
import { Theme } from '../ui/theme';
import { Space, spaceFor, SPACES } from './spaces';

export function useSpaces() {
  const { spaces } = useApp();
  return {
    all: [...SPACES, ...(spaces ?? [])],
    find: (id: unknown) => spaceFor(id, spaces),
  };
}

export function spaceTint(space: Space, theme: Theme) {
  return 'color' in space ? theme.spaceColors[space.color] : theme.showcase.spaces[space.id];
}
