import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CartAdjustmentNotice, CartItem, Product } from '../types';

export const CART_STORAGE_KEY = 'shadecraft_cart';
export const MAX_CART_ITEM_QUANTITY = 999;
export const MAX_CART_LINES = 100;

export type AddItemResult = {
  added: number;
  quantityInCart: number;
  capped: boolean;
};

type CartContextValue = {
  items: CartItem[];
  totalCount: number;
  adjustmentNotices: CartAdjustmentNotice[];
  clearAdjustmentNotices: () => void;
  getItemQuantity: (productId: number) => number;
  addItem: (productId: number, quantity?: number, maxAvailable?: number) => AddItemResult;
  setQuantity: (productId: number, quantity: number, maxAvailable?: number) => void;
  removeItem: (productId: number) => void;
  clearCart: () => void;
  reconcileWithCatalog: (products: Product[]) => CartAdjustmentNotice[];
};

const CartContext = createContext<CartContextValue | null>(null);

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function sanitizeCartItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const byProductId = new Map<number, number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as Record<string, unknown>;
    const productId = candidate.product_id;
    const quantity = candidate.quantity;

    if (!isPositiveInteger(productId) || !isPositiveInteger(quantity)) {
      continue;
    }

    if (!byProductId.has(productId) && byProductId.size >= MAX_CART_LINES) {
      continue;
    }

    const existing = byProductId.get(productId) ?? 0;
    const merged = Math.min(MAX_CART_ITEM_QUANTITY, existing + quantity);
    byProductId.set(productId, merged);
  }

  const sanitized: CartItem[] = [];
  for (const [product_id, quantity] of byProductId.entries()) {
    sanitized.push({ product_id, quantity });
  }
  return sanitized;
}

function loadCartFromStorage(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeCartItems(parsed);
  } catch {
    return [];
  }
}

function saveCartToStorage(items: CartItem[]): void {
  try {
    // Persist ONLY product_id and quantity — never prices, names, customer, shipping, or payment data
    const minimal: CartItem[] = items.map(({ product_id, quantity }) => ({
      product_id,
      quantity,
    }));
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(minimal));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => loadCartFromStorage());
  const [adjustmentNotices, setAdjustmentNotices] = useState<CartAdjustmentNotice[]>([]);
  const itemsRef = useRef<CartItem[]>(items);

  useEffect(() => {
    itemsRef.current = items;
    saveCartToStorage(items);
  }, [items]);

  // Keep cart in sync if localStorage changes in another tab
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key !== CART_STORAGE_KEY) {
        return;
      }
      const next = loadCartFromStorage();
      itemsRef.current = next;
      setItems(next);
    }

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const clearAdjustmentNotices = useCallback(() => {
    setAdjustmentNotices([]);
  }, []);

  const getItemQuantity = useCallback(
    (productId: number): number => {
      const found = items.find((item) => item.product_id === productId);
      return found ? found.quantity : 0;
    },
    [items],
  );

  const addItem = useCallback(
    (productId: number, quantity = 1, maxAvailable?: number): AddItemResult => {
      if (!isPositiveInteger(productId) || !isPositiveInteger(quantity)) {
        return { added: 0, quantityInCart: 0, capped: false };
      }

      const maxCap =
        maxAvailable !== undefined
          ? Math.min(MAX_CART_ITEM_QUANTITY, Math.max(0, Math.floor(maxAvailable)))
          : MAX_CART_ITEM_QUANTITY;

      const currentItems = itemsRef.current;
      const existing = currentItems.find((item) => item.product_id === productId);
      const currentQty = existing ? existing.quantity : 0;

      if (maxCap === 0) {
        return { added: 0, quantityInCart: currentQty, capped: true };
      }

      const desiredQty = currentQty + quantity;
      const nextQty = Math.min(desiredQty, maxCap);
      const added = Math.max(0, nextQty - currentQty);
      const capped = desiredQty > maxCap;

      if (added > 0) {
        let nextItems: CartItem[];
        if (existing) {
          nextItems = currentItems.map((item) =>
            item.product_id === productId ? { product_id: productId, quantity: nextQty } : item,
          );
        } else if (currentItems.length < MAX_CART_LINES) {
          nextItems = [...currentItems, { product_id: productId, quantity: nextQty }];
        } else {
          return { added: 0, quantityInCart: 0, capped: true };
        }
        itemsRef.current = nextItems;
        setItems(nextItems);
      }

      return { added, quantityInCart: nextQty, capped };
    },
    [],
  );

  const setQuantity = useCallback(
    (productId: number, quantity: number, maxAvailable?: number): void => {
      if (!isPositiveInteger(productId)) {
        return;
      }

      const floored = Number.isFinite(quantity) ? Math.floor(quantity) : 0;
      const maxCap =
        maxAvailable !== undefined
          ? Math.min(MAX_CART_ITEM_QUANTITY, Math.max(0, Math.floor(maxAvailable)))
          : MAX_CART_ITEM_QUANTITY;

      const currentItems = itemsRef.current;

      if (floored <= 0 || maxCap <= 0) {
        const nextItems = currentItems.filter((item) => item.product_id !== productId);
        if (nextItems.length !== currentItems.length) {
          itemsRef.current = nextItems;
          setItems(nextItems);
        }
        return;
      }

      const clamped = Math.min(floored, maxCap);
      const exists = currentItems.some((item) => item.product_id === productId);
      let nextItems: CartItem[];

      if (exists) {
        nextItems = currentItems.map((item) =>
          item.product_id === productId ? { product_id: productId, quantity: clamped } : item,
        );
      } else if (currentItems.length < MAX_CART_LINES) {
        nextItems = [...currentItems, { product_id: productId, quantity: clamped }];
      } else {
        return;
      }

      itemsRef.current = nextItems;
      setItems(nextItems);
    },
    [],
  );

  const removeItem = useCallback((productId: number): void => {
    const currentItems = itemsRef.current;
    const nextItems = currentItems.filter((item) => item.product_id !== productId);
    if (nextItems.length !== currentItems.length) {
      itemsRef.current = nextItems;
      setItems(nextItems);
    }
  }, []);

  const clearCart = useCallback((): void => {
    itemsRef.current = [];
    setItems([]);
    setAdjustmentNotices([]);
  }, []);

  const reconcileWithCatalog = useCallback((products: Product[]): CartAdjustmentNotice[] => {
    const productMap = new Map<number, Product>();
    for (const product of products) {
      productMap.set(product.id, product);
    }

    const currentItems = itemsRef.current;
    const nextItems: CartItem[] = [];
    const notices: CartAdjustmentNotice[] = [];
    let changed = false;

    for (const item of currentItems) {
      const product = productMap.get(item.product_id);
      if (!product) {
        changed = true;
        notices.push({
          product_id: item.product_id,
          message: `Product #${item.product_id} is no longer available and was removed from your cart.`,
        });
        continue;
      }

      if (product.available_quantity <= 0) {
        changed = true;
        notices.push({
          product_id: item.product_id,
          message: `${product.name} is currently out of stock and was removed from your cart.`,
        });
        continue;
      }

      const cappedAvailable = Math.min(MAX_CART_ITEM_QUANTITY, product.available_quantity);
      if (item.quantity > cappedAvailable) {
        changed = true;
        nextItems.push({ product_id: item.product_id, quantity: cappedAvailable });
        notices.push({
          product_id: item.product_id,
          message: `${product.name} quantity was adjusted from ${item.quantity} to ${cappedAvailable} to match current stock.`,
        });
        continue;
      }

      nextItems.push({ product_id: item.product_id, quantity: item.quantity });
    }

    if (changed) {
      itemsRef.current = nextItems;
      setItems(nextItems);
    }

    if (notices.length > 0) {
      setAdjustmentNotices(notices);
    }

    return notices;
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totalCount,
      adjustmentNotices,
      clearAdjustmentNotices,
      getItemQuantity,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
      reconcileWithCatalog,
    }),
    [
      items,
      totalCount,
      adjustmentNotices,
      clearAdjustmentNotices,
      getItemQuantity,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
      reconcileWithCatalog,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}
