import { useColorScheme } from 'react-native';
import type { SpaceColor } from '../spaces/spaces';

// Cream, teal and orange app palette. Keep action orange separate from brand teal.
export const COLORS = {
  bg: '#F3EFE7', surface: '#FFFFFF', surfaceMuted: '#E6E0D4', divider: '#EEE9DF',
  border: '#D6CFC1', ink: '#1B1F1D', inkMuted: '#5E6662', teal: '#1F6B5C',
  tealLight: '#CFE6DF', night: '#1E2422', nightRaised: '#333C39', orange: '#F2643A',
  negative: '#C2452D', positiveOnDark: '#6FD3B8',
} as const;

export interface Theme {
  bg: string;
  surface: string;
  glass: string;
  glassStrong: string;
  text: string;
  muted: string;
  accent: string;
  action: string;
  // Text and icons on the orange action fill. Ink, not white: white on the orange is only 3.2:1.
  onAction: string;
  nav: string;
  navRaised: string;
  navMuted: string;
  onAccent: string;
  ornament: string;
  selection: string;
  danger: string;
  border: string;
  rosette: string;
  bannerBg: string;
  bannerText: string;
  photoDim: string;
  counterBg: string;
  blurTint: 'light' | 'dark';
  dock: { bar: string; chip: string; idle: string; selected: string; edge: string; action: string; onAction: string };
  spaceColors: Record<SpaceColor, string>;
  showcase: { start: string; end: string; ink: string; spaces: Record<'personal' | 'family' | 'home' | 'travel' | 'others', string> };
}

const light: Theme = {
  spaceColors: { lavender: '#E9E4DC', sage: '#E0ECE5', sand: '#EFE6D7', blue: '#DFEAE7', rose: '#F1E5DE', graphite: '#E4E4DF' },
  showcase: { start: COLORS.night, end: COLORS.night, ink: '#FFFFFF', spaces: { personal: '#E9E4DC', family: '#E0ECE5', home: '#EFE6D7', travel: '#DFEAE7', others: '#E8E5EE' } },
  counterBg: COLORS.night,
  dock: { bar: COLORS.night, chip: COLORS.nightRaised, idle: '#AEB7B3', selected: '#FFFFFF', edge: 'transparent', action: COLORS.orange, onAction: COLORS.ink },
  bg: COLORS.bg, surface: COLORS.surface,
  glass: COLORS.surface, glassStrong: COLORS.surface,
  text: COLORS.ink, muted: COLORS.inkMuted, accent: COLORS.teal, action: COLORS.orange, onAction: COLORS.ink,
  nav: COLORS.night, navRaised: COLORS.nightRaised, navMuted: '#AEB7B3', onAccent: '#FFFFFF',
  ornament: COLORS.teal, selection: COLORS.teal, danger: '#BD4029',
  border: COLORS.border, rosette: '#686F69',
  bannerBg: '#E7E1D6', bannerText: COLORS.ink, photoDim: 'transparent', blurTint: 'light',
};

const dark: Theme = {
  spaceColors: { lavender: '#34332F', sage: '#293A33', sand: '#3B352A', blue: '#2A3938', rose: '#3B302E', graphite: '#343A36' },
  showcase: { start: COLORS.night, end: COLORS.night, ink: '#FFFFFF', spaces: { personal: '#34332F', family: '#293A33', home: '#3B352A', travel: '#2A3938', others: '#34313D' } },
  counterBg: COLORS.night,
  dock: { bar: COLORS.night, chip: COLORS.nightRaised, idle: '#AEB7B3', selected: '#FFFFFF', edge: 'transparent', action: COLORS.orange, onAction: COLORS.ink },
  bg: '#171E1B', surface: '#252D29', glass: '#252D29', glassStrong: '#252D29',
  text: '#F3F0E8', muted: '#BEC8C1', accent: '#6FD3B8', action: COLORS.orange, onAction: COLORS.ink,
  nav: COLORS.night, navRaised: COLORS.nightRaised, navMuted: '#AEB7B3', onAccent: '#10241D',
  ornament: '#6FD3B8', selection: '#6FD3B8', danger: '#FF8A66',
  border: '#59645D', rosette: '#AEB7B3',
  bannerBg: '#303A35', bannerText: '#F3F0E8', photoDim: 'rgba(0, 0, 0, 0.12)', blurTint: 'dark',
};

// Type roles. `button` is the primary button label; `headline` a standalone screen message (boot, errors).
export const TYPE = { caption: 12, secondary: 14, body: 16, section: 18, button: 18, headline: 24, title: 31, display: 32 } as const;
// Spacing steps for padding, margin and gap. Values off this scale are deliberate (optical alignment).
export const SPACE = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const TRACKING = { tight: -0.7, caps: 0.5 } as const;
// control is the prototype's primary-button radius (17); sm stays for chips and small tiles.
export const RADIUS = { none: 0, xs: 4, sm: 14, control: 30, md: 22, lg: 28, pill: 999 } as const;
export const SHADOW = {
  // Document panels: a barely-there lift, as the prototype's `0 4px 15px #31457009`.
  soft: { shadowColor: COLORS.night, shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  medium: { shadowColor: COLORS.night, shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  heavy: { shadowColor: COLORS.night, shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
} as const;

export const palettes = { light, dark } as const;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
