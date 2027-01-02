import { useRouter } from 'expo-router';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { createTips, TIP_PRODUCTS } from '../src/purchases/store';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { LiveText } from '../src/ui/LiveText';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { SPACE, TRACKING, TYPE, useTheme } from '../src/ui/theme';

export default function TipScreen() {
  const router = useRouter();
  const theme = useTheme();
  const tips = useMemo(() => createTips(async () => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw new Error('Unsupported store');
    const store: typeof import('expo-iap') = require('expo-iap');
    return store;
  }), []);
  const state = useSyncExternalStore(tips.subscribe, tips.getSnapshot, tips.getSnapshot);
  useEffect(() => {
    void tips.open();
    return () => { void tips.dispose(); };
  }, [tips]);
  const messages = strings.tip.messages;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Panel style={styles.panel}>
          <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">{strings.tip.title}</Text>
          <Text style={[styles.body, { color: theme.text }]}>{strings.tip.body}</Text>
          {TIP_PRODUCTS.map((product) => state.prices[product.id] && (
            <Button key={product.id} variant="secondary" label={strings.tip.buy(product.label, state.prices[product.id]!)}
              disabled={state.busy} onPress={() => { void tips.buy(product.id); }} testID={`buy-${product.id}`} />
          ))}
          {state.busy && <LiveText style={[styles.body, { color: theme.muted }]}>{strings.tip.loading}</LiveText>}
          {state.message && <LiveText style={[styles.body, { color: theme.text }]} testID="tip-message">
            {messages[state.message]}
          </LiveText>}
          {state.message === 'unavailable' && <Button variant="secondary" label={strings.tip.retry}
            onPress={() => { void tips.open(); }} testID="retry-tips" />}
          <Button variant="secondary" label={strings.common.close} onPress={() => router.back()} testID="tip-done" />
        </Panel>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg },
  panel: { padding: 20, gap: SPACE.lg },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight },
  body: { fontSize: TYPE.body },
});
