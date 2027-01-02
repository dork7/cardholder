import { Pressable, StyleSheet, View } from 'react-native';
import { DocumentSort } from '../cards/listing';
import { strings } from '../strings';
import { BottomSheet } from './BottomSheet';
import { Text } from './Text';
import { SPACE, TYPE, useTheme } from './theme';

interface Props {
  visible: boolean;
  sort: DocumentSort;
  expiringOnly: boolean;
  showOrder?: boolean; // false where the list has a fixed order, such as Recently visited
  onSort: (sort: DocumentSort) => void;
  onExpiringOnly: (on: boolean) => void;
  onClose: () => void;
}

const orders: [DocumentSort, string][] = [
  ['name', strings.home.sortName],
  ['expiry', strings.home.sortExpiry],
  ['added', strings.home.sortAdded],
];

export function SortSheet({ visible, sort, expiringOnly, showOrder = true, onSort, onExpiringOnly, onClose }: Props) {
  const theme = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} backdropLabel={strings.common.close} style={styles.sheet} testID="sort-sheet">
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">{strings.home.sortLabel}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={strings.common.close} testID="sort-close" style={styles.close}>
          <Text style={{ color: theme.text, fontSize: TYPE.secondary }}>{strings.common.close}</Text>
        </Pressable>
      </View>
      {showOrder && <View accessibilityRole="radiogroup" accessibilityLabel={strings.home.sortLabel}>
        {orders.map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => onSort(key)}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: sort === key }}
            testID={`sort-${key}`}
            style={[styles.option, { borderColor: theme.border, backgroundColor: sort === key ? theme.bannerBg : 'transparent' }]}
          >
            <Text style={{ color: theme.text, fontSize: TYPE.body }}>{label}</Text>
          </Pressable>
        ))}
      </View>}
      <Pressable
        onPress={() => onExpiringOnly(!expiringOnly)}
        accessibilityRole="checkbox"
        accessibilityLabel={strings.home.expiringSoon}
        accessibilityState={{ checked: expiringOnly }}
        testID="filter-expiring"
        style={[styles.option, { borderColor: theme.border, backgroundColor: expiringOnly ? theme.bannerBg : 'transparent' }]}
      >
        <Text style={{ color: theme.text, fontSize: TYPE.body }}>{strings.home.expiringSoon}</Text>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: SPACE.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: TYPE.section, fontWeight: '700' },
  close: { minHeight: 44, paddingHorizontal: SPACE.md, justifyContent: 'center' },
  option: { minHeight: 48, paddingHorizontal: SPACE.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
});
