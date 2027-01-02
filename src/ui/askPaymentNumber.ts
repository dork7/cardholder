import { paymentEnding } from '../analysis/paymentCard';

import { strings } from '../strings';
import { dialog } from './dialog';

export function askPaymentNumber(number: string, replacing: boolean): Promise<boolean> {
  return new Promise((resolve) => dialog.alert(
    strings.edit.confirmNumber(paymentEnding(number)),
    replacing ? strings.edit.replaceNumberBody : strings.edit.confirmNumberBody,
    [
      { text: strings.common.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: strings.edit.saveNumber, onPress: () => resolve(true) },
    ],
    { cancelable: true, onDismiss: () => resolve(false) },
  ));
}
