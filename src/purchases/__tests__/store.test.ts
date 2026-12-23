import type { Product, Purchase } from 'expo-iap';
import { createTips, PurchaseStore, TIP_PRODUCTS } from '../store';

type StoreError = Parameters<Parameters<PurchaseStore['purchaseErrorListener']>[0]>[0];
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
const purchase = (patch: Partial<Purchase> = {}): Purchase => ({
  id: 'order-1', productId: 'tip_small', purchaseToken: 'token-1',
  purchaseState: 'purchased', quantity: 1, transactionDate: 123,
  store: 'google', storeId: 'play', isAutoRenewing: false, isAcknowledgedAndroid: false,
  ...patch,
});
const product = (id: string, displayPrice: string): Product => ({
  id, type: 'in-app', platform: 'android', displayPrice,
  currency: 'AED', description: 'Tip', title: 'Tip', nameAndroid: 'Tip',
});

function setup() {
  let onPurchase: (value: Purchase) => void = () => {};
  let onError: (value: StoreError) => void = () => {};
  const api = {
    initConnection: jest.fn(async () => true),
    endConnection: jest.fn(async () => true),
    fetchProducts: jest.fn(async () => [product('tip_small', 'AED 5.00'), product('tip_medium', 'AED 15.00'), product('tip_large', 'AED 35.00')]),
    requestPurchase: jest.fn(async () => null),
    getAvailablePurchases: jest.fn(async (): Promise<Purchase[]> => []),
    finishTransaction: jest.fn(async () => undefined),
    isTransactionVerifiedIOS: jest.fn(async () => true),
    purchaseUpdatedListener: jest.fn((listener: typeof onPurchase) => { onPurchase = listener; return { remove: jest.fn() }; }),
    purchaseErrorListener: jest.fn((listener: typeof onError) => { onError = listener; return { remove: jest.fn() }; }),
  } satisfies PurchaseStore;
  const loadStore = jest.fn(async () => api);
  const tips = createTips(loadStore);
  return { tips, api, loadStore, emit: (p: Purchase) => onPurchase(p), error: (e: StoreError) => onError(e) };
}

test('store connects only when the tip screen opens and shows local prices', async () => {
  const s = setup();
  expect(s.loadStore).not.toHaveBeenCalled();
  await s.tips.open();
  expect(s.api.fetchProducts).toHaveBeenCalledWith({ skus: TIP_PRODUCTS.map((p) => p.id), type: 'in-app' });
  expect(s.tips.getSnapshot().prices).toEqual({ tip_small: 'AED 5.00', tip_medium: 'AED 15.00', tip_large: 'AED 35.00' });
  await s.tips.dispose();
  expect(s.api.endConnection).toHaveBeenCalledTimes(1);
});

test('a completed tip is consumed and can be purchased again', async () => {
  const s = setup();
  await s.tips.open();
  await s.tips.buy('tip_small');
  expect(s.api.requestPurchase).toHaveBeenCalledWith({ type: 'in-app', request: {
    google: { skus: ['tip_small'] },
    apple: { sku: 'tip_small', andDangerouslyFinishTransactionAutomatically: false },
  } });
  s.emit(purchase());
  s.emit(purchase());
  await flush();
  expect(s.api.finishTransaction).toHaveBeenCalledTimes(1);
  expect(s.api.finishTransaction).toHaveBeenCalledWith({ purchase: purchase(), isConsumable: true });
  expect(s.tips.getSnapshot().message).toBe('thank-you');
  await s.tips.buy('tip_small');
  s.emit(purchase({ id: 'order-2', purchaseToken: 'token-2' }));
  await flush();
  expect(s.api.finishTransaction).toHaveBeenCalledTimes(2);
  await s.tips.dispose();
});

test('a resolved purchase request keeps the buttons busy until the store reports completion', async () => {
  const s = setup();
  await s.tips.open();
  await s.tips.buy('tip_small'); // requestPurchase resolves before the purchase event.
  expect(s.tips.getSnapshot().busy).toBe(true);
  await s.tips.buy('tip_medium');
  expect(s.api.requestPurchase).toHaveBeenCalledTimes(1);
  s.emit(purchase());
  await flush();
  expect(s.tips.getSnapshot()).toMatchObject({ busy: false, message: 'thank-you' });
  await s.tips.buy('tip_medium');
  expect(s.api.requestPurchase).toHaveBeenCalledTimes(2);
  await s.tips.dispose();
});

test('a request that rejects as cancelled clears busy without a message', async () => {
  const s = setup();
  await s.tips.open();
  s.api.requestPurchase.mockRejectedValueOnce({ code: 'user-cancelled' });
  await s.tips.buy('tip_small');
  expect(s.tips.getSnapshot()).toMatchObject({ busy: false, message: null });
  await s.tips.buy('tip_small');
  expect(s.api.requestPurchase).toHaveBeenCalledTimes(2);
  await s.tips.dispose();
});

test('cancellation is silent and a later tip still works', async () => {
  const s = setup();
  await s.tips.open();
  await s.tips.buy('tip_medium');
  s.error({ name: 'PurchaseError', message: 'cancelled', code: 'user-cancelled' } as StoreError);
  expect(s.tips.getSnapshot().message).toBeNull();
  await s.tips.buy('tip_medium');
  expect(s.api.requestPurchase).toHaveBeenCalledTimes(2);
  await s.tips.dispose();
});

test('pending, unrelated and invalid purchases are not consumed', async () => {
  const s = setup();
  await s.tips.open();
  s.emit(purchase({ purchaseState: 'pending' }));
  s.emit(purchase({ productId: 'cardholder.unlimited' }));
  s.emit(purchase({ purchaseState: undefined }));
  await flush();
  expect(s.api.finishTransaction).not.toHaveBeenCalled();
  await s.tips.dispose();
});

test('an unfinished consumable is retried on the next visit', async () => {
  const s = setup();
  s.api.getAvailablePurchases.mockResolvedValue([purchase()]);
  await s.tips.open();
  expect(s.api.finishTransaction).toHaveBeenCalledWith({ purchase: purchase(), isConsumable: true });
  await s.tips.dispose();
});

test('failed consumption stays recoverable and never stores an unlock', async () => {
  const s = setup();
  await s.tips.open();
  s.api.finishTransaction.mockRejectedValueOnce(new Error('Store offline'));
  s.emit(purchase());
  await flush();
  expect(s.tips.getSnapshot().message).toBe('finishing-failed');
  s.emit(purchase());
  await flush();
  expect(s.api.finishTransaction).toHaveBeenCalledTimes(2);
  expect(s.tips.getSnapshot().message).toBe('thank-you');
  await s.tips.dispose();
});

test('an iOS tip without a unified token is verified and finished by transaction id', async () => {
  const s = setup();
  await s.tips.open();
  const ios = purchase({ id: 'ios-order', purchaseToken: null, store: 'apple', storeId: 'apple' });
  s.emit(ios);
  await flush();
  expect(s.api.isTransactionVerifiedIOS).toHaveBeenCalledWith('tip_small');
  expect(s.api.finishTransaction).toHaveBeenCalledWith({ purchase: ios, isConsumable: true });
  await s.tips.dispose();
});
