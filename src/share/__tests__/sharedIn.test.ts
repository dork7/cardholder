import { planShared, setPendingShared, takePendingShared } from '../sharedIn';

const photo = (n: number) => ({ path: `/cache/${n}.jpg`, mimeType: 'image/jpeg' });
const pdf = { path: '/cache/lease.pdf', mimeType: 'application/pdf' };

test('one photo uses the existing editor and several files open batch review', () => {
  expect(planShared([photo(1)])).toEqual({ kind: 'photos', paths: ['/cache/1.jpg'] });
  expect(planShared([photo(1), photo(2)])).toEqual({ kind: 'batch', files: [photo(1), photo(2)] });
  expect(planShared([photo(1), pdf, photo(2)])).toEqual({ kind: 'batch', files: [photo(1), pdf, photo(2)] });
});

test('one PDF is a PDF document, also when the sending app gives no proper type', () => {
  expect(planShared([pdf])).toEqual({ kind: 'pdf', path: '/cache/lease.pdf' });
  expect(planShared([{ path: '/cache/0.bin', mimeType: 'application/octet-stream', fileName: 'Lease.PDF' }])).toEqual({
    kind: 'pdf',
    path: '/cache/0.bin',
  });
});

test('a share without a supported file is refused', () => {
  expect(planShared([])).toBeNull();
  expect(planShared([{ path: '/cache/a.mp4', mimeType: 'video/mp4' }])).toBeNull();
});

test('what was shared is handed over once', () => {
  expect(takePendingShared()).toBeNull();
  setPendingShared({ kind: 'pdf', path: '/cache/lease.pdf' });
  expect(takePendingShared()).toEqual({ kind: 'pdf', path: '/cache/lease.pdf' });
  expect(takePendingShared()).toBeNull();
});
