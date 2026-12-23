import { requireOptionalNativeModule } from 'expo';

export type PhotoProblem = 'blur' | 'glare' | 'cutoff';

export interface PhotoQualityMetrics {
  sharpness: number; // average absolute Laplacian in a downsampled image
  contrast: number; // grayscale standard deviation
  whiteRatio: number; // nearly white pixels
  clippedLines: number; // recognized text lines touching an image edge
}

interface QualityModule {
  measureQuality?(jpegBase64: string): Promise<PhotoQualityMetrics>;
}

const native = requireOptionalNativeModule<QualityModule>('CardOcr');

// Only very strong signals produce a warning. Blank and low-text documents can otherwise be valid.
// Blur: almost no edges at any contrast (a defocused card keeps its colours, so contrast stays normal),
// or few edges on a flat, low-contrast image. On 512 px samples, the synthetic test cards in `dataSet/`
// measure 4.4–14.7 sharpness and the blurry licence 0.5, so a cutoff of 1 leaves a wide margin.
const BLUR_SHARPNESS = 1;

export function photoQualityProblem(metrics: PhotoQualityMetrics): PhotoProblem | null {
  if (metrics.clippedLines >= 2) return 'cutoff';
  if (metrics.whiteRatio > 0.85 && metrics.contrast < 18) return 'glare';
  if (metrics.sharpness < BLUR_SHARPNESS || (metrics.sharpness < 1.5 && metrics.contrast < 12)) return 'blur';
  return null;
}

export async function checkPhotoQuality(jpegBase64: string): Promise<PhotoProblem | null> {
  if (!native?.measureQuality) return null; // Older builds and unsupported platforms do not block saving.
  try {
    return photoQualityProblem(await native.measureQuality(jpegBase64));
  } catch (e) {
    console.warn('Checking photo quality failed', e);
    return null;
  }
}
