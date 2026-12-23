import type { Purchase } from 'expo-iap';

// Importing this module does not load or connect to the native store.
export type PurchaseStore = Pick<typeof import('expo-iap'),
  | 'initConnection' | 'endConnection' | 'fetchProducts' | 'requestPurchase'
  | 'getAvailablePurchases' | 'finishTransaction' | 'purchaseUpdatedListener'
  | 'purchaseErrorListener' | 'isTransactionVerifiedIOS'>;

export const TIP_PRODUCTS = [
  { id: 'tip_small', label: 'Small coffee' },
  { id: 'tip_medium', label: 'Medium coffee' },
  { id: 'tip_large', label: 'Large coffee' },
] as const;
export type TipProductId = (typeof TIP_PRODUCTS)[number]['id'];
const tipIds = new Set<string>(TIP_PRODUCTS.map((product) => product.id));

export type TipMessage = 'pending' | 'failed' | 'unavailable' | 'thank-you' | 'finishing-failed';
export interface TipState {
  busy: boolean;
  prices: Partial<Record<TipProductId, string>>;
  message: TipMessage | null;
}

export function createTips(loadStore: () => Promise<PurchaseStore>) {
  let state: TipState = { busy: false, prices: {}, message: null };
  const listeners = new Set<() => void>();
  let store: PurchaseStore | null = null;
  let connection: Promise<PurchaseStore> | null = null;
  let subscriptions: { remove(): void }[] = [];
  let closed = false;
  let requested: TipProductId | null = null;
  const handling = new Map<string, Promise<void>>();
  const finished = new Set<string>();

  const update = (patch: Partial<TipState>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const errorCode = (error: unknown) =>
    typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  const reportPurchase = (productId: string, message: TipMessage) => {
    if (requested && requested !== productId) return;
    requested = null;
    update({ busy: false, message });
  };

  const complete = async (purchase: Purchase, api: PurchaseStore) => {
    if (!tipIds.has(purchase.productId)) return;
    if (purchase.purchaseState === 'pending') {
      reportPurchase(purchase.productId, 'pending');
      return;
    }
    if (purchase.purchaseState !== 'purchased' || (purchase.storeId === 'play' && !purchase.purchaseToken)) return;
    if (purchase.storeId !== 'apple' && purchase.storeId !== 'play') throw new Error('Unexpected store');
    if (purchase.storeId === 'apple' && (
      ('revocationDateIOS' in purchase && purchase.revocationDateIOS != null) ||
      !(await api.isTransactionVerifiedIOS(purchase.productId))
    )) throw new Error('The store could not verify the purchase');
    // Finishing consumes the one-time product. No local entitlement or receipt is stored.
    await api.finishTransaction({ purchase, isConsumable: true });
    finished.add(purchase.purchaseToken ?? purchase.id);
    reportPurchase(purchase.productId, 'thank-you');
  };

  const handle = (purchase: Purchase, api: PurchaseStore): Promise<void> => {
    if (!tipIds.has(purchase.productId)) return Promise.resolve();
    const key = purchase.purchaseToken ?? purchase.id;
    if (finished.has(key)) return Promise.resolve();
    const existing = handling.get(key);
    if (existing) return existing;
    const task = complete(purchase, api).finally(() => handling.delete(key));
    handling.set(key, task);
    return task;
  };

  const connect = (): Promise<PurchaseStore> => {
    if (connection) return connection;
    connection = (async () => {
      const api = await loadStore();
      if (closed) throw new Error('Tip screen closed');
      store = api;
      subscriptions = [
        api.purchaseUpdatedListener((purchase) => {
          void handle(purchase, api).catch(() => reportPurchase(purchase.productId, 'finishing-failed'));
        }),
        api.purchaseErrorListener((error) => {
          requested = null;
          update({ busy: false, message: errorCode(error) === 'user-cancelled' ? null
            : errorCode(error) === 'pending' || errorCode(error) === 'deferred-payment' ? 'pending' : 'failed' });
        }),
      ];
      if (!(await api.initConnection())) throw new Error('Store unavailable');
      if (closed) throw new Error('Tip screen closed');
      return api;
    })().catch(async (error: unknown) => {
      subscriptions.forEach((subscription) => subscription.remove());
      subscriptions = [];
      await store?.endConnection().catch(() => {});
      store = null;
      connection = null;
      throw error;
    });
    return connection;
  };

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async open() {
      if (closed || state.busy) return;
      update({ busy: true, message: null });
      try {
        const api = await connect();
        const [products, unfinished] = await Promise.all([
          api.fetchProducts({ skus: TIP_PRODUCTS.map((product) => product.id), type: 'in-app' }),
          api.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true }),
        ]);
        if (closed) return;
        const prices: TipState['prices'] = {};
        for (const product of products ?? []) {
          if (tipIds.has(product.id) && product.type === 'in-app' && product.displayPrice) {
            prices[product.id as TipProductId] = product.displayPrice;
          }
        }
        update({ prices, message: Object.keys(prices).length ? null : 'unavailable' });
        for (const purchase of unfinished) await handle(purchase, api);
      } catch {
        update({ message: 'unavailable' });
      } finally {
        update({ busy: false });
      }
    },
    async buy(id: TipProductId) {
      if (closed || state.busy || !state.prices[id]) return;
      requested = id;
      update({ busy: true, message: null });
      try {
        const api = await connect();
        if (closed) return;
        // The transaction arrives through the listener, not this promise.
        await api.requestPurchase({
          type: 'in-app',
          request: {
            google: { skus: [id] },
            apple: { sku: id, andDangerouslyFinishTransactionAutomatically: false },
          },
        });
      } catch (error) {
        // A listener may have completed the purchase before the request promise rejects.
        if (requested === id) {
          requested = null;
          update({ busy: false, message: errorCode(error) === 'user-cancelled' ? null
            : errorCode(error) === 'pending' || errorCode(error) === 'deferred-payment' ? 'pending' : 'failed' });
        }
      }
    },
    async dispose() {
      closed = true;
      listeners.clear();
      subscriptions.forEach((subscription) => subscription.remove());
      subscriptions = [];
      await connection?.catch(() => {});
      await Promise.allSettled(handling.values());
      await store?.endConnection().catch(() => {});
    },
  };
}
