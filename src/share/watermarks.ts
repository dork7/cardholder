import * as SecureStore from 'expo-secure-store';

const KEY = 'shareWatermarks';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
export const MAX_WATERMARK_LENGTH = 80;
export const MAX_SAVED_WATERMARKS = 20;

export function normalizeWatermarks(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = value.trim().replace(/\s+/g, ' ');
    const key = text.toLocaleLowerCase();
    if (!text || [...text].length > MAX_WATERMARK_LENGTH || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= MAX_SAVED_WATERMARKS) break;
  }
  return result;
}

export async function loadWatermarks(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(KEY, OPTIONS);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeWatermarks(parsed.filter((value): value is string => typeof value === 'string')) : [];
  } catch {
    return [];
  }
}

export async function rememberWatermark(value: string): Promise<string[]> {
  const current = await loadWatermarks();
  const next = normalizeWatermarks([value, ...current]);
  if (!next.length || next[0] !== value.trim().replace(/\s+/g, ' ')) return current;
  await SecureStore.setItemAsync(KEY, JSON.stringify(next), OPTIONS);
  return next;
}
