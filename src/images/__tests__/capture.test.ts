import ImagePicker from 'react-native-image-crop-picker';
import { IMAGE_MAX_EDGE } from '../../config';
import { cropSharedImage, pickImage } from '../capture';

jest.mock('react-native-image-crop-picker', () => ({
  __esModule: true,
  default: { openPicker: jest.fn(), openCropper: jest.fn(), clean: jest.fn(() => Promise.resolve()) },
}));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ exists: false, delete: jest.fn() })),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => ({
        renderAsync: async () => ({ saveAsync: async () => ({ base64: 'THUMB', uri: 'file:///tmp/thumb.jpg' }) }),
      }),
    }),
  },
}));

const picker = ImagePicker as unknown as { openPicker: jest.Mock; openCropper: jest.Mock };
const picked = { data: 'JPEG', path: '/tmp/crop.jpg', width: 1600, height: 1009 };

beforeEach(() => {
  picker.openPicker.mockResolvedValue(picked);
  picker.openCropper.mockResolvedValue(picked);
});

// Left unset, the cropper scales every crop down to fit 200 × 200, too small to read a card.
test('a photo from the library is cropped to fit IMAGE_MAX_EDGE, not the 200 px default', async () => {
  await pickImage();
  expect(picker.openPicker).toHaveBeenCalledWith(
    expect.objectContaining({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, freeStyleCropEnabled: true }),
  );
});

test('a shared photo gets the same size', async () => {
  await cropSharedImage('/tmp/shared.jpg');
  expect(picker.openCropper).toHaveBeenCalledWith(
    expect.objectContaining({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, path: 'file:///tmp/shared.jpg' }),
  );
});

test('the saved image keeps the crop it was given, with its thumbnail', async () => {
  expect(await pickImage()).toEqual({ jpegBase64: 'JPEG', aspect: 1600 / 1009, thumbJpegBase64: 'THUMB' });
});
