import { strings } from '../strings';
import { dialog } from './dialog';

// Asked when a new or received card looks like one already saved (src/cards/duplicates.ts).
export function askReplace(name: string): Promise<'replace' | 'keep' | 'cancel'> {
  return new Promise((resolve) =>
    dialog.alert(
      strings.edit.duplicateTitle(name),
      strings.edit.duplicateBody,
      [
        { text: strings.common.cancel, style: 'cancel', onPress: () => resolve('cancel') },
        { text: strings.edit.keepBoth, onPress: () => resolve('keep') },
        { text: strings.edit.replace, style: 'destructive', onPress: () => resolve('replace') },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') },
    ),
  );
}
