import { Image, ImageProps } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import { useTheme } from './theme';

// Small neutral BlurHashes derived from synthetic light and graphite swatches.
// The placeholder never contains content from the user's library.
const PLACEHOLDER = {
  light: { blurhash: 'K6PQ87_3-;~qIUxu_3%MRj', width: 16, height: 16 },
  dark: { blurhash: 'K05#hS~qD%~q-;M{00D%xu', width: 16, height: 16 },
};

type Props = Omit<ImageProps, 'source' | 'placeholder' | 'placeholderContentFit' | 'transition'> & {
  uri: string | null;
  showPlaceholder?: boolean;
};

export function LoadingPhoto({ uri, showPlaceholder = true, ...props }: Props) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  return <Image
    {...props}
    source={uri ? { uri } : null}
    placeholder={showPlaceholder ? PLACEHOLDER[theme.blurTint] : undefined}
    placeholderContentFit="fill"
    transition={reduceMotion ? 0 : { duration: 150, skipOnCacheHit: 'memory' }}
    cachePolicy="memory"
  />;
}
