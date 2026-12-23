const mockOpenPicker = jest.fn();
const mockOpenCropper = jest.fn();
jest.mock('react-native-image-crop-picker', () => ({
  __esModule: true,
  default: {
    openPicker: (...a: unknown[]) => mockOpenPicker(...a),
    openCropper: (...a: unknown[]) => mockOpenCropper(...a),
    clean: () => Promise.resolve(),
  },
}));
const mockDetect = jest.fn();
jest.mock('../smartCrop', () => ({ detectCardBounds: (uri: string) => mockDetect(uri), cropRect: () => null }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
jest.mock('expo-file-system', () => {
  class File { exists = false; uri: string; constructor(uri: string) { this.uri = uri; } delete() {} }
  class Directory { exists = false; delete() {} }
  return { File, Directory, Paths: { cache: '/cache' } };
});
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///thumb.jpg', base64: 'THUMB' }) }) }),
    }),
  },
}));

import { IMAGE_MAX_EDGE } from '../../config';

type Capture = typeof import('../capture');

// The crop options are fixed when the module loads, so each platform gets its own copy.
function loadOn(os: 'android' | 'ios'): Capture {
  let capture!: Capture;
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    capture = require('../capture');
  });
  return capture;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOpenPicker.mockResolvedValue({ path: '/picked.jpg' });
  mockOpenCropper.mockResolvedValue({ path: '/cropped.jpg', data: 'JPEG', width: 800, height: 800 });
  mockDetect.mockResolvedValue(null);
});

describe('on Android', () => {
  const { cropSharedImage, pickImage } = loadOn('android');

  // A width × height there would start the crop as a square instead of around the document.
  test('a document photo is cropped freely, starting around the document', async () => {
    await pickImage();
    expect(mockDetect).toHaveBeenCalled();
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ freeStyleCropEnabled: true });
    expect(mockOpenCropper.mock.calls[0][0]).not.toHaveProperty('width');
    expect(mockOpenCropper.mock.calls[0][0]).not.toHaveProperty('height');
  });

  test('a square crop is held to 1:1 and starts from the whole photo', async () => {
    const picked = await pickImage('square');
    expect(mockDetect).not.toHaveBeenCalled();
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ path: 'file:///picked.jpg', freeStyleCropEnabled: false, width: 800, height: 800 });
    expect(picked).toEqual({ image: { jpegBase64: 'JPEG', aspect: 1, thumbJpegBase64: 'THUMB' }, original: null });
  });

  test('a camera photo for a profile uses the same square crop', async () => {
    await cropSharedImage('file:///shot.jpg', 'square');
    expect(mockDetect).not.toHaveBeenCalled();
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ path: 'file:///shot.jpg', freeStyleCropEnabled: false, width: 800, height: 800 });
  });
});

describe('on iOS', () => {
  const { cropSharedImage, pickImage } = loadOn('ios');

  // Left unset, the iOS cropper scales every crop down to fit 200 × 200, too small to read a card.
  test('a photo from the library is cropped to fit IMAGE_MAX_EDGE, not the 200 px default', async () => {
    await pickImage();
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, freeStyleCropEnabled: true });
  });

  test('a shared photo gets the same size', async () => {
    await cropSharedImage('/tmp/shared.jpg');
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, path: 'file:///tmp/shared.jpg' });
  });

  test('the saved image keeps the crop it was given, with its thumbnail', async () => {
    mockOpenCropper.mockResolvedValue({ path: '/cropped.jpg', data: 'JPEG', width: 1600, height: 1009 });
    expect(await pickImage()).toEqual({ image: { jpegBase64: 'JPEG', aspect: 1600 / 1009, thumbJpegBase64: 'THUMB' }, original: null });
  });

  test('a square profile crop stays 800 px a side', async () => {
    await pickImage('square');
    expect(mockOpenCropper.mock.calls[0][0]).toMatchObject({ freeStyleCropEnabled: false, width: 800, height: 800 });
  });
});
