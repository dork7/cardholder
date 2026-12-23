import { loadWatermarks, normalizeWatermarks, rememberWatermark } from '../watermarks';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
  getItemAsync: async (key: string) => mockSaved.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockSaved.set(key, value); },
}));

beforeEach(() => mockSaved.clear());

test('normalizes blank and repeated labels without changing their display case', () => {
  expect(normalizeWatermarks(['  For Alice  ', 'for alice', '', '  2026  only  '])).toEqual(['For Alice', '2026 only']);
});

test('remembers several watermark texts in device secure storage', async () => {
  await rememberWatermark('For Alice');
  await rememberWatermark('2026 only');
  expect(await loadWatermarks()).toEqual(['2026 only', 'For Alice']);
  expect([...mockSaved.values()][0]).toContain('For Alice');
});

test('ignores invalid stored data and overlong input', async () => {
  mockSaved.set('shareWatermarks', '{bad');
  expect(await loadWatermarks()).toEqual([]);
  expect(await rememberWatermark('x'.repeat(81))).toEqual([]);
  expect(mockSaved.get('shareWatermarks')).toBe('{bad');
});
