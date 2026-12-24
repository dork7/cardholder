import { Card } from '../cards/types';
import { strings } from '../strings';
import { SqlDb } from '../storage/sqlDb';
import { formatActivityAgo } from '../time/dates';

export interface DocumentVisit {
  id: string;
  visitedAt: number;
}

export async function recordDocumentVisit(db: SqlDb, id: string, visitedAt = Date.now()): Promise<void> {
  await db.runAsync(
    `INSERT INTO document_visits (id, visited_at)
       SELECT id, ? FROM cards WHERE id = ? AND deleted_at IS NULL
       ON CONFLICT(id) DO UPDATE SET visited_at = excluded.visited_at`,
    [visitedAt, id],
  );
}

export function listDocumentVisits(db: SqlDb): Promise<DocumentVisit[]> {
  return db.getAllAsync<DocumentVisit>(
    `SELECT visits.id, visits.visited_at AS visitedAt
       FROM document_visits AS visits JOIN cards ON cards.id = visits.id
       WHERE cards.deleted_at IS NULL ORDER BY visits.visited_at DESC, visits.id`,
    [],
  );
}

// Saving a new document counts as its first visit, so it says "Added" until it is opened.
export function visitLabel(card: Pick<Card, 'createdAt'>, visitedAt: number, now: number): string {
  const ago = formatActivityAgo(visitedAt, now);
  return visitedAt === card.createdAt ? strings.home.added(ago) : strings.home.opened(ago);
}
