import { fields, images, makeStore } from '../../../test/fixtures';
import { FREE_CARD_LIMIT } from '../../config';
import { batchItem, saveBatch } from '../batchImport';

jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));

const sample = (name: string, tags = '') => batchItem({ path: `file:///tmp/${name}.jpg`, fileName: `${name}.jpg`, mimeType: 'image/jpeg' },
  { tags, personId: null, spaceId: 'travel' });

test('keeps failures in review and saves subsequent files with their own fields', async () => {
  const { store } = await makeStore();
  const progress = jest.fn();
  const result = await saveBatch(store, [sample('one'), sample('broken'), sample('three', 'Trip, Health')], true, progress,
    async (item) => {
      if (item.name === 'broken') throw new Error('Unreadable photo');
      return images(item.name);
    });
  expect(result.saved.map((item) => item.name)).toEqual(['one', 'three']);
  expect(result.failed).toEqual(new Set(['file:///tmp/broken.jpg']));
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(await store.get(result.saved[1].id)).toMatchObject({ spaceId: 'travel', tags: ['Trip', 'Health'] });
});

test('stops at the free limit and does not read files beyond available slots', async () => {
  const { store } = await makeStore();
  for (let i = 0; i < FREE_CARD_LIMIT - 1; i++) await store.create(fields(), images('existing'));
  const read = jest.fn(async () => images('new'));
  const result = await saveBatch(store, [sample('one'), sample('two')], false, () => {}, read);
  expect(result.saved).toHaveLength(1);
  expect(result.attempted).toBe(1);
  expect(read).toHaveBeenCalledTimes(1);
  expect(await store.count()).toBe(FREE_CARD_LIMIT);
});
