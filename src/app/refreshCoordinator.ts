import { Note } from '../notes/noteStore';
import { Card, Folder, Person } from '../cards/types';
import { CustomSpace } from '../spaces/spaces';

export interface AppSnapshot {
  cards: Card[];
  notes: Note[];
  folders: Folder[];
  people: Person[];
  spaces: CustomSpace[];
  savedTags: string[];
}

export interface RefreshCoordinatorOptions {
  apply(snapshot: AppSnapshot): void;
  syncReminders(cards: Card[], notes: Note[], people: Person[]): Promise<void>;
  onSyncError?(error: unknown): void;
}

export interface RefreshCoordinator {
  // Reads a snapshot and applies it only if no newer load has started since. Resolves true when applied.
  load(read: () => Promise<AppSnapshot>): Promise<boolean>;
  // Resolves when no reminder sync is running or queued.
  idle(): Promise<void>;
}

// Overlapping refreshes are normal (every mutation calls refresh). Two rules keep the result right:
// 1. Latest wins: only the newest load may apply state or request a reminder sync.
// 2. Reminder syncs cancel-then-schedule, so they must never overlap; requests that arrive while one
//    runs are coalesced into a single follow-up sync that uses the newest cards.
export function createRefreshCoordinator(options: RefreshCoordinatorOptions): RefreshCoordinator {
  let latest = 0;
  let pendingSnapshot: AppSnapshot | null = null;
  let running: Promise<void> | null = null;

  const drain = async () => {
    while (pendingSnapshot) {
      const snapshot = pendingSnapshot;
      pendingSnapshot = null;
      try {
        await options.syncReminders(snapshot.cards, snapshot.notes, snapshot.people);
      } catch (error) {
        options.onSyncError?.(error);
      }
    }
    running = null;
  };

  const requestSync = (snapshot: AppSnapshot) => {
    pendingSnapshot = snapshot;
    if (!running) running = drain();
  };

  return {
    async load(read) {
      const ticket = ++latest;
      let snapshot: AppSnapshot;
      try {
        snapshot = await read();
      } catch (error) {
        if (ticket !== latest) return false;
        throw error;
      }
      if (ticket !== latest) return false;
      options.apply(snapshot);
      requestSync(snapshot);
      return true;
    },
    async idle() {
      while (running) await running;
    },
  };
}
