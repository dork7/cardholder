import { palettes, Theme } from '../theme';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The opaque layers text can sit on: the page and each lifted surface.
const surfaces = (t: Theme) => ({ bg: t.bg, surface: t.surface, bannerBg: t.bannerBg });

describe.each(Object.entries(palettes))('%s palette', (_, t) => {
  test.each(Object.entries(surfaces(t)))('body and secondary text reach 4.5:1 on %s', (_, ground) => {
    expect(contrast(t.text, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.muted, ground)).toBeGreaterThanOrEqual(4.5);
  });

  test('Showcase labels stay legible on the featured gradient and space cards', () => {
    for (const stop of [t.showcase.start, t.showcase.end]) {
      expect(contrast(t.showcase.ink, stop)).toBeGreaterThanOrEqual(4.5);
    }
    for (const ground of [...Object.values(t.showcase.spaces), ...Object.values(t.spaceColors)]) {
      expect(contrast(t.text, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('button labels reach 4.5:1 on the filled accent', () => {
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
  });

  test('primary button, add button and dock action labels reach 4.5:1 on the orange action fill', () => {
    expect(contrast(t.onAction, t.action)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.dock.onAction, t.dock.action)).toBeGreaterThanOrEqual(4.5);
  });

  test('destructive text reaches 4.5:1 on the page', () => {
    expect(contrast(t.danger, t.bg)).toBeGreaterThanOrEqual(4.5);
  });

  test('the filled accent stands out from the page by 3:1', () => {
    expect(contrast(t.accent, t.bg)).toBeGreaterThanOrEqual(3);
  });
});

test('ink is off-black, never pure black', () => {
  for (const t of Object.values(palettes)) {
    expect(t.text).not.toBe('#000000');
    expect(t.accent).not.toBe('#000000');
  }
});

test('dark mode uses off-white text and lifts surfaces with lighter greys', () => {
  const { dark } = palettes;
  expect(dark.text).not.toBe('#FFFFFF');
  expect(luminance(dark.surface)).toBeGreaterThan(luminance(dark.bg));
  expect(luminance(dark.bannerBg)).toBeGreaterThan(luminance(dark.surface));
});

test('cream and teal tokens stay distinct across appearances', () => {
  expect(palettes.dark).toMatchObject({
    bg: '#171E1B', surface: '#252D29', text: '#F3F0E8', muted: '#BEC8C1',
    accent: '#6FD3B8', action: '#F2643A', danger: '#FF8A66', blurTint: 'dark',
    showcase: { start: '#1E2422', end: '#1E2422' },
  });
  expect(palettes.dark.border).toBe('#59645D');
  expect(palettes.light).toMatchObject({
    bg: '#F3EFE7', surface: '#FFFFFF', text: '#1B1F1D', accent: '#1F6B5C', action: '#F2643A', blurTint: 'light',
  });
});
