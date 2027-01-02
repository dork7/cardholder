import { Ref, useCallback, useState } from 'react';
import { FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { IMAGE_MAX_EDGE } from '../config';
import { usePdfPages } from '../hooks/usePdf';
import { strings } from '../strings';
import { SPACE, TYPE, useTheme } from './theme';
import { ZoomableImage } from './ZoomableImage';
import { LiveText } from './LiveText';

interface Props {
  pdfBase64: string | null; // null while the stored PDF is loading
  pageCount: number;
  name: string;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  showPageNumber?: boolean;
  onZoomChange?: (zoomed: boolean) => void;
  onPressPage?: () => void;
  fitRef?: Ref<() => void>;
}

// The whole PDF, one page per screen: swipe sideways between pages, pinch to zoom into one.
export function PdfPager({ pdfBase64, pageCount, name, initialPage = 0, onPageChange, showPageNumber = true, onZoomChange, onPressPage, fitRef }: Props) {
  const theme = useTheme();
  const pages = usePdfPages(pdfBase64, pageCount, IMAGE_MAX_EDGE);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(initialPage);
  const [zoomed, setZoomed] = useState(false);
  const reportZoom = useCallback((value: boolean) => {
    setZoomed(value);
    onZoomChange?.(value);
  }, [onZoomChange]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) {
      const page = Math.max(0, Math.min(pageCount - 1, Math.round(e.nativeEvent.contentOffset.x / width)));
      setCurrent(page);
      onPageChange?.(page);
    }
  };

  return (
    <View style={[styles.fill, !showPageNumber && { gap: 0 }]}>
      {showPageNumber && (
        <LiveText style={{ fontSize: TYPE.secondary, color: theme.muted, textAlign: 'center' }}>
          {strings.card.page(current + 1, pageCount)}
        </LiveText>
      )}
      <View style={styles.fill} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} testID="pdf-pager">
        {width > 0 && (
          <FlatList
            key={width}
            testID="pdf-pages"
            initialScrollIndex={current}
            data={Array.from({ length: pageCount }, (_, i) => i)}
            keyExtractor={(i) => String(i)}
            extraData={pages}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScrollEnd}
            getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
            renderItem={({ item }) => (
              <View style={{ width, height: '100%' }}>
                <ZoomableImage
                  uri={pages[item]?.uri ?? null}
                  accessibilityLabel={strings.card.imageLabel(name, strings.card.page(item + 1, pageCount))}
                  onZoomChange={item === current ? reportZoom : undefined}
                  onPress={onPressPage}
                  fitRef={item === current ? fitRef : undefined}
                />
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: SPACE.xs },
});
