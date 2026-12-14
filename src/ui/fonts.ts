import { FONT } from './Text';

// Passed to expo-font's useFonts in the root layout. Bundled assets: works offline.
export const FONTS = {
  [FONT.regular]: require('../../assets/fonts/Outfit-Regular.ttf'),
  [FONT.medium]: require('../../assets/fonts/Outfit-Medium.ttf'),
  [FONT.semibold]: require('../../assets/fonts/Outfit-SemiBold.ttf'),
  [FONT.bold]: require('../../assets/fonts/Outfit-Bold.ttf'),
};
