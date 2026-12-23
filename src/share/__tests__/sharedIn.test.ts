import { PDF_MAX_BYTES } from '../../config';
import { importType, isOversizedPdf } from '../documentImport';
import { setPendingShared, takePendingShared } from '../sharedIn';

test.each([
  ['application/pdf', 'Lease', 'application/pdf'],
  ['application/octet-stream', 'Lease.PDF', 'application/pdf'],
  ['image/*', 'front.jpeg', 'image/jpeg'],
  ['image/png', 'scan', 'image/png'],
  ['image/heic', 'scan', 'image/heic'],
  ['image/gif', 'front.jpg', null],
  ['application/vnd.google-apps.document', 'Lease.pdf', null],
  ['', 'unknown', null],
])('uses MIME and the filename to decide which files are supported (%s, %s)', (mime, name, type) => {
  expect(importType(mime!, name!)).toBe(type);
});

test('refuses PDFs strictly above the size limit', () => {
  expect(isOversizedPdf('application/pdf', PDF_MAX_BYTES)).toBe(false);
  expect(isOversizedPdf('application/pdf', PDF_MAX_BYTES + 1)).toBe(true);
  expect(isOversizedPdf('image/jpeg', PDF_MAX_BYTES + 1)).toBe(false);
});

test('what was shared is handed over once', () => {
  expect(takePendingShared()).toBeNull();
  setPendingShared({ kind: 'pdf', path: '/cache/lease.pdf' });
  expect(takePendingShared()).toEqual({ kind: 'pdf', path: '/cache/lease.pdf' });
  expect(takePendingShared()).toBeNull();
});
