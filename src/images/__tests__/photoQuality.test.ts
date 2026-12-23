import { photoQualityProblem } from '../photoQuality';

test('only strong image-quality signals trigger a warning', () => {
  expect(photoQualityProblem({ sharpness: 12, contrast: 48, whiteRatio: 0.25, clippedLines: 0 })).toBeNull();
  expect(photoQualityProblem({ sharpness: 1, contrast: 10, whiteRatio: 0.15, clippedLines: 0 })).toBe('blur');
  expect(photoQualityProblem({ sharpness: 10, contrast: 12, whiteRatio: 0.92, clippedLines: 0 })).toBe('glare');
  expect(photoQualityProblem({ sharpness: 12, contrast: 48, whiteRatio: 0.25, clippedLines: 2 })).toBe('cutoff');
  expect(photoQualityProblem({ sharpness: 12, contrast: 48, whiteRatio: 0.25, clippedLines: 1 })).toBeNull();
});

// Metrics measured as the native module does (512 px edge) on the e2e fixtures in `dataSet/`.
test('a defocused card with normal contrast is flagged as blurry (#55, e2e A-15)', () => {
  expect(photoQualityProblem({ sharpness: 0.53, contrast: 57.1, whiteRatio: 0, clippedLines: 0 })).toBe('blur');
});

test('sharp but plain cards are not flagged', () => {
  expect(photoQualityProblem({ sharpness: 4.43, contrast: 57.4, whiteRatio: 0.004, clippedLines: 0 })).toBeNull();
  expect(photoQualityProblem({ sharpness: 9.43, contrast: 64.5, whiteRatio: 0.002, clippedLines: 0 })).toBeNull();
  expect(photoQualityProblem({ sharpness: 1.2, contrast: 40, whiteRatio: 0.1, clippedLines: 0 })).toBeNull();
});
