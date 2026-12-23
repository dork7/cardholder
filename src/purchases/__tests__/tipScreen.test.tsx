import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Purchase } from 'expo-iap';
import TipScreen from '../../../app/tip';
import { strings } from '../../strings';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));
let mockOnPurchase: (purchase: Purchase) => void;
let mockOnError: (error: { code?: string }) => void;
const mockInit = jest.fn(async () => true);
const mockRequest = jest.fn(async () => null);
const mockFinish = jest.fn(async () => {});
jest.mock('expo-iap', () => ({
  initConnection: () => mockInit(),
  endConnection: async () => true,
  fetchProducts: async () => [
    { id: 'tip_small', type: 'in-app', displayPrice: 'AED 5.00' },
    { id: 'tip_medium', type: 'in-app', displayPrice: 'AED 15.00' },
    { id: 'tip_large', type: 'in-app', displayPrice: 'AED 35.00' },
  ],
  requestPurchase: () => mockRequest(),
  getAvailablePurchases: async () => [],
  finishTransaction: () => mockFinish(),
  isTransactionVerifiedIOS: async () => true,
  purchaseUpdatedListener: (listener: typeof mockOnPurchase) => { mockOnPurchase = listener; return { remove: () => {} }; },
  purchaseErrorListener: (listener: typeof mockOnError) => { mockOnError = listener; return { remove: () => {} }; },
}));

beforeEach(() => jest.clearAllMocks());

test('tip screen shows no-unlock wording and localized buttons, then thanks after consumption', async () => {
  await render(<TipScreen />);
  expect(screen.getByText(strings.tip.body)).toBeTruthy();
  await waitFor(() => expect(screen.getByTestId('buy-tip_small')).toBeTruthy());
  expect(mockInit).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Small coffee · AED 5.00')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByTestId('buy-tip_small')));
  expect(mockRequest).toHaveBeenCalledTimes(1);
  await act(async () => mockOnPurchase({
    id: 'order', productId: 'tip_small', purchaseToken: 'token', purchaseState: 'purchased',
    quantity: 1, transactionDate: 123, store: 'google', storeId: 'play', isAutoRenewing: false,
  }));
  expect(mockFinish).toHaveBeenCalledTimes(1);
  expect(screen.getByText(strings.tip.messages['thank-you'])).toBeTruthy();
  expect(screen.getByTestId('buy-tip_small')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('tip-done'));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

test('a cancelled tip shows no error and keeps the choices', async () => {
  await render(<TipScreen />);
  await waitFor(() => expect(screen.getByTestId('buy-tip_medium')).toBeTruthy());
  await act(async () => fireEvent.press(screen.getByTestId('buy-tip_medium')));
  await act(async () => mockOnError({ code: 'user-cancelled' }));
  expect(screen.queryByTestId('tip-message')).toBeNull();
  expect(screen.getByTestId('buy-tip_medium')).toBeTruthy();
});
