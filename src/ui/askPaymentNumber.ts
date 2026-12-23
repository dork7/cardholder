import { paymentEnding } from '../analysis/paymentCard';
import { Alert } from 'react-native';
import { strings } from '../strings';

export function askPaymentNumber(number: string, replacing: boolean): Promise<boolean> {
  return new Promise((resolve) => Alert.alert(
    strings.edit.confirmNumber(paymentEnding(number)),
    replacing ? strings.edit.replaceNumberBody : strings.edit.confirmNumberBody,
    [
      { text: strings.common.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: strings.edit.saveNumber, onPress: () => resolve(true) },
    ],
    { cancelable: true, onDismiss: () => resolve(false) },
  ));
}
