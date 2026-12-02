import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { LiveText } from '../ui/LiveText';
import { TYPE, useTheme } from '../ui/theme';
import { isHomePinSupported, requestHomePin } from './homeWidget';

export function WidgetSettings() {
  const theme = useTheme();
  const [supported, setSupported] = useState(isHomePinSupported);
  const [busy, setBusy] = useState(false);
  const requesting = useRef(false);

  useFocusEffect(useCallback(() => {
    const updateSupport = () => setSupported(isHomePinSupported());
    updateSupport();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') updateSupport();
    });
    return () => sub.remove();
  }, []));

  const add = async () => {
    if (requesting.current) return;
    requesting.current = true;
    setBusy(true);
    try {
      if (!await requestHomePin()) setSupported(false);
    } catch {
      setSupported(false);
    } finally {
      requesting.current = false;
      setBusy(false);
    }
  };

  return supported
    ? <Button label={strings.widget.addToHome} onPress={add} disabled={busy} variant="secondary" />
    : <LiveText style={{ color: theme.muted, fontSize: TYPE.secondary }}>{strings.widget.addManually}</LiveText>;
}
