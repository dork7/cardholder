import { dropIndex, movePinned } from '../pinOrder';

test('movePinned moves one id and keeps the rest in order', () => {
  expect(movePinned(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'd', 'a']);
  expect(movePinned(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  expect(movePinned(['a', 'b'], 0, 0)).toEqual(['a', 'b']);
  expect(movePinned(['a', 'b'], 1, 2)).toEqual(['a', 'b']);
  expect(movePinned(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
});

describe('dropIndex in a two-column grid', () => {
  const grid = { count: 4, columns: 2, stepX: 160, stepY: 150 };
  test('a short drag stays in place', () => {
    expect(dropIndex(0, 40, 30, grid)).toBe(0);
  });
  test('across and down land in the matching slot', () => {
    expect(dropIndex(0, 160, 0, grid)).toBe(1);
    expect(dropIndex(0, 0, 150, grid)).toBe(2);
    expect(dropIndex(0, 170, 160, grid)).toBe(3);
    expect(dropIndex(3, -160, -150, grid)).toBe(0);
  });
  test('a drag past the edge stops at the last slot', () => {
    expect(dropIndex(0, 900, 900, grid)).toBe(3);
    expect(dropIndex(3, -900, -900, grid)).toBe(0);
    expect(dropIndex(0, 0, 900, { ...grid, count: 3 })).toBe(2);
  });
  test('under RTL the columns run right to left', () => {
    expect(dropIndex(0, -160, 0, { ...grid, rtl: true })).toBe(1);
  });
});
