import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { strings } from '../strings';
import { markPrompted, usePendingCrash } from './crashes';
import { dialog } from '../ui/dialog';

// Once per crash, after the app is open and unlocked, offer to add context before sharing.
export function CrashPrompt() {
  const router = useRouter();
  const pending = usePendingCrash();
  const ask = pending !== null && !pending.prompted;
  useEffect(() => {
    if (!ask || !pending) return;
    void markPrompted();
    dialog.alert(strings.feedback.crashTitle, strings.feedback.crashBody, [
      { text: strings.report.promptNotNow, style: 'cancel' },
      { text: strings.feedback.addDetails, onPress: () => router.push('/feedback?crash=1') },
    ]);
  }, [ask, pending, router]);
  return null;
}
