import { render, screen } from '@testing-library/react-native';
import { ICON_PATHS, RetroIcon } from '../RetroIcon';

test('every outline glyph has a nonempty vector path', () => {
  for (const [name, path] of Object.entries(ICON_PATHS)) {
    expect({ name, path }).toEqual({ name, path: expect.stringMatching(/[Mm]/) });
  }
});

test('the appearance icon changes for system, light and dark', async () => {
  const drawings: string[] = [];
  for (const appearance of ['system', 'light', 'dark'] as const) {
    const view = await render(<RetroIcon name="appearance" appearance={appearance} size={28} />);
    drawings.push(JSON.stringify(screen.toJSON()));
    await view.unmount();
  }
  expect(new Set(drawings).size).toBe(3);
});

type Node = { type: string; props: Record<string, unknown>; children?: (Node | string)[] | null };
const circles = (node: Node | string): Node[] => typeof node === 'string' ? []
  : [...(node.type === 'RNSVGCircle' ? [node] : []), ...(node.children ?? []).flatMap(circles)];

test('the sun draws a filled disc when on and an outlined one when off', async () => {
  const on = await render(<RetroIcon name="sun" color="#111111" selected />);
  const onDisc = circles(screen.toJSON() as Node)[0];
  await on.unmount();
  const off = await render(<RetroIcon name="sun" color="#111111" />);
  const offDisc = circles(screen.toJSON() as Node)[0];
  expect(onDisc.props.fill).toBeTruthy();
  expect(offDisc.props.fill).toBeFalsy();
});

test('the staff toggles have a rotate arrow and a sun in the action set', () => {
  expect(ICON_PATHS['rotate-arrow']).toMatch(/[Mm]/);
  expect(ICON_PATHS.sun).toMatch(/[Mm]/);
});
