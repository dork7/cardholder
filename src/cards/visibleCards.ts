import { PROFILES_ENABLED } from '../config';
import type { Card } from './types';

// Filter the library snapshot only. Backup and restore read the complete store.
export function visibleCards<T extends Card>(cards: T[]): T[] {
  return PROFILES_ENABLED ? cards : cards.filter((card) => !card.profile);
}
