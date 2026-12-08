import { fakeDrive } from '../fakeDrive';
import { DriveError } from '../../src/backup/drive/driveApi';

test('createFolder nests a folder inside a parent', async () => {
  const { client, folders } = fakeDrive();
  const root = await client.createFolder('Travel');
  const spain = await client.createFolder('Spain', root);
  expect(folders.get(spain)!.parent).toBe(root);
  expect(await client.folderExists(spain)).toBe(true);
  // folders without a parent are at root
  expect(folders.get(root)!.parent).toBeNull();
});

test("list shows a folder's files and child folders, with the folder flag", async () => {
  const { client } = fakeDrive();
  const root = await client.createFolder('Travel');
  const spain = await client.createFolder('Spain', root);
  const file = await client.upload(spain, 'Passport.pdf', new Uint8Array([1, 2, 3]));
  const loose = await client.upload(root, 'loose.txt', new Uint8Array([9]));
  await client.trash(file);

  const rootFiles = await client.list(root);
  expect(rootFiles.map((f) => f.name)).toEqual(['Spain', 'loose.txt']);
  expect(rootFiles.find((f) => f.name === 'Spain')?.folder).toBe(true);
  expect(rootFiles.find((f) => f.name === 'loose.txt')?.folder).toBe(false);
  expect(await client.list(spain)).toEqual([]);
  expect(await client.download(loose)).toEqual(new Uint8Array([9]));
});

test('download of a missing or trashed file fails', async () => {
  const { client } = fakeDrive();
  const file = await client.upload('folder1', 'a.jpg', new Uint8Array([1]));
  await client.trash(file);
  await expect(client.download('file1')).rejects.toMatchObject({ kind: 'not-found' });
  await expect(client.download(file)).rejects.toMatchObject({ kind: 'not-found' });
});

test('rename changes a file or folder name', async () => {
  const { client } = fakeDrive();
  const root = await client.createFolder('Travel');
  const file = await client.upload(root, 'Passport.pdf', new Uint8Array([1]));
  await client.rename(file, 'Passport (2).pdf');
  await client.rename(root, 'Trips');

  expect((await client.list(root)).map((f) => f.name)).toEqual(['Passport (2).pdf']);
  expect(await client.findFolder('Trips')).toBe(root);
  expect(await client.findFolder('Travel')).toBeNull();
});

test('move changes a file parent', async () => {
  const { client } = fakeDrive();
  const personal = await client.createFolder('Personal');
  const travel = await client.createFolder('Travel');
  const file = await client.upload(personal, 'Visa checklist.md', new Uint8Array([1]));
  await client.move(file, travel);

  expect((await client.list(personal)).map((f) => f.name)).toEqual([]);
  expect((await client.list(travel)).map((f) => f.name)).toEqual(['Visa checklist.md']);
});

test('move changes a folder parent', async () => {
  const { client } = fakeDrive();
  const root = await client.createFolder('Doc Keeper Backups');
  const spain = await client.createFolder('Spain', root);
  const europe = await client.createFolder('Europe');
  const file = await client.upload(spain, 'Passport.pdf', new Uint8Array([1]));
  await client.move(spain, europe);

  expect((await client.list(root)).map((f) => f.name)).toEqual([]);
  expect((await client.list(europe)).map((f) => f.name)).toEqual(['Spain']); // list now includes child folders
  expect(await client.download(file)).toEqual(new Uint8Array([1])); // the folder's id is unchanged
});

test('replace overwrites a file contents and keeps its id', async () => {
  const { client } = fakeDrive();
  const folder = await client.createFolder('Travel');
  const file = await client.upload(folder, 'Passport.pdf', new Uint8Array([1]));
  await client.replace(file, new Uint8Array([2, 3, 4, 5]));

  expect(await client.download(file)).toEqual(new Uint8Array([2, 3, 4, 5]));
  expect((await client.list(folder))[0].size).toBe(4);
  await expect(client.replace('nope', new Uint8Array([1]))).rejects.toMatchObject({ kind: 'not-found' });
});

test('trash keeps the id but hides the file and folder', async () => {
  const { client } = fakeDrive();
  const spain = await client.createFolder('Spain');
  const file = await client.upload(spain, 'Passport.pdf', new Uint8Array([1]));
  await client.trash(file);
  await client.trash(spain);

  expect((await client.list(spain)).map((f) => f.name)).toEqual([]);
  expect(await client.folderExists(spain)).toBe(false);
  await expect(client.download(file)).rejects.toMatchObject({ kind: 'not-found' });
  await expect(client.trash('nothing')).rejects.toMatchObject({ kind: 'not-found' });
});

test('trashing a folder hides its whole subtree', async () => {
  const { client } = fakeDrive();
  const spain = await client.createFolder('Spain');
  const city = await client.createFolder('Madrid', spain);
  const file = await client.upload(city, 'Passport.pdf', new Uint8Array([1]));
  await client.trash(spain);

  expect(await client.list(spain)).toEqual([]);
  expect(await client.list(city)).toEqual([]);
  expect(await client.folderExists(city)).toBe(false);
  await expect(client.download(file)).rejects.toMatchObject({ kind: 'not-found' });
  // a file sitting beside the trashed folder is unaffected
  const sibling = await client.upload('folder1', 'sibling.txt', new Uint8Array([2]));
  expect(await client.download(sibling)).toEqual(new Uint8Array([2]));
});

test('remove deletes a file for good', async () => {
  const { client } = fakeDrive();
  const file = await client.upload('folder1', 'a.jpg', new Uint8Array([1]));
  await client.remove(file);
  await expect(client.download(file)).rejects.toMatchObject({ kind: 'not-found' });
});

test('a dropped file is invisible until it is granted', async () => {
  const { client, dropFile, grant, inFolder } = fakeDrive();
  const folder = await client.createFolder('Travel');
  const granted = dropFile(folder, 'front.jpg', new Uint8Array([1]), true);
  const notYet = dropFile(folder, 'back.jpg', new Uint8Array([2]));

  expect((await client.list(folder)).map((f) => f.id)).toEqual([granted]);
  expect(await client.download(granted)).toEqual(new Uint8Array([1]));
  await expect(client.download(notYet)).rejects.toMatchObject({ kind: 'not-found' });
  expect(inFolder(folder).map((f) => f.id)).toEqual([granted]);

  grant(notYet);
  expect((await client.list(folder)).map((f) => f.id).sort()).toEqual([granted, notYet].sort());
  expect(await client.download(notYet)).toEqual(new Uint8Array([2]));
});

test('trashing a dropped file hides it', async () => {
  const { client, dropFile, grant } = fakeDrive();
  const folder = await client.createFolder('Travel');
  const file = dropFile(folder, 'front.jpg', new Uint8Array([1]), true);
  grant(file);
  await client.trash(file);

  expect(await client.list(folder)).toEqual([]);
  await expect(client.download(file)).rejects.toMatchObject({ kind: 'not-found' });
});
