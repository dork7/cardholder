import { FOLDER_NAME_MAX_LENGTH } from '../config';

export const SPACES = [
  { id: 'personal', name: 'Personal' },
  { id: 'family', name: 'Family' },
  { id: 'home', name: 'Home' },
  { id: 'travel', name: 'Travel' },
  { id: 'others', name: 'Others' },
] as const;

export const SPACE_COLORS = ['lavender', 'sage', 'sand', 'blue', 'rose', 'graphite'] as const;
export type SpaceColor = (typeof SPACE_COLORS)[number];
export type BuiltInSpace = (typeof SPACES)[number];
export type CustomSpaceId = `space_${string}`;
export type SpaceId = BuiltInSpace['id'] | CustomSpaceId;
export type CustomSpace = { id: CustomSpaceId; name: string; color: SpaceColor };
export type Space = BuiltInSpace | CustomSpace;

export const isCustomSpaceId = (value: unknown): value is CustomSpaceId =>
  typeof value === 'string' && /^space_[0-9a-f]{32}$/.test(value);

export function spaceFor(value: unknown, custom: readonly CustomSpace[] = []): Space {
  return SPACES.find((space) => space.id === value) ?? custom.find((space) => space.id === value) ?? SPACES[0];
}

// Preserve a valid custom id while decoding a document or note. The library resolves it against
// its registry, and write paths check that it still exists before accepting an assignment.
export function storedSpaceId(value: unknown): SpaceId {
  return isCustomSpaceId(value) ? value : spaceFor(value).id;
}

export const sameSpaceName = (a: string, b: string) =>
  a.normalize('NFKC').toLocaleLowerCase() === b.normalize('NFKC').toLocaleLowerCase();

export const isSpaceColor = (value: unknown): value is SpaceColor =>
  SPACE_COLORS.some((color) => color === value);

export function spaceName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && [...name].length <= FOLDER_NAME_MAX_LENGTH && !/[\r\n]/.test(name) ? name : null;
}
