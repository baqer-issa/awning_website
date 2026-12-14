export type Product = {
  id: number;
  name: string;
  description: string;
  category: string;
  price: string;
  available_quantity: number;
  image_url: string;
  specifications: Record<string, string>;
};

export type ApiErrorField = {
  field: string;
  message: string;
};

export type ApiErrorShortage = {
  product_id: number;
  requested: number;
  available: number;
};

export type ApiErrorDetails = {
  fields?: ApiErrorField[];
  shortages?: ApiErrorShortage[];
  product_ids?: number[];
};

export type ApiErrorEnvelope = {
  code: string;
  message: string;
  details?: ApiErrorDetails;
};

export type StockLevel = 'in_stock' | 'low_stock' | 'out_of_stock';

export type StockInfo = {
  level: StockLevel;
  label: string;
  badgeLabel: string | null;
};

export type CartItem = {
  product_id: number;
  quantity: number;
};

export type CartAdjustmentNotice = {
  product_id: number;
  message: string;
};

export type CustomerInfo = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
};

export type ShippingInfo = {
  address: string;
  apartment: string;
  city: string;
  state: string;
  zip_code: string;
  country: string;
};

export type PaymentMethod = 'DEMO_VISA' | 'DEMO_MASTERCARD' | 'DEMO_DISCOVER';

export type QuoteLine = {
  product_id: number;
  name: string;
  quantity: number;
  unit_price: string;
  line_total: string;
};

export type OrderQuote = {
  lines: QuoteLine[];
  subtotal: string;
  shipping_cost: string;
  tax: string;
  total: string;
};

export type OrderCreatePayload = {
  customer: CustomerInfo;
  shipping: ShippingInfo;
  items: CartItem[];
  payment_method: PaymentMethod;
};

export type OrderConfirmation = OrderQuote & {
  confirmation_number: string;
  payment_reference: string;
};

export const LOW_STOCK_THRESHOLD = 3;
export const FREE_SHIPPING_THRESHOLD_CENTS = 100000;
export const STANDARD_SHIPPING_CENTS = 4999;

export const SHOP_CATEGORIES = ['All', 'Residential', 'Commercial', 'Motorized'] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

export function parsePriceToCents(value: string | number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return 0;
  }
  return Math.round(numeric * 100);
}

export function formatMoney(value: string | number): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numeric)) {
    return '$0.00';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(numeric);
}

export function formatCents(cents: number): string {
  return formatMoney(cents / 100);
}

export function calculateEstimatedTaxCents(subtotalCents: number): number {
  if (subtotalCents <= 0) {
    return 0;
  }
  // 7.5% rounded half-up to nearest cent
  return Math.floor((subtotalCents * 75 + 500) / 1000);
}

export function getStockInfo(availableQuantity: number): StockInfo {
  if (availableQuantity <= 0) {
    return {
      level: 'out_of_stock',
      label: 'Currently unavailable',
      badgeLabel: 'Currently unavailable',
    };
  }
  if (availableQuantity <= LOW_STOCK_THRESHOLD) {
    const label = `Only ${availableQuantity} left`;
    return {
      level: 'low_stock',
      label,
      badgeLabel: label,
    };
  }
  return {
    level: 'in_stock',
    label: `${availableQuantity} available`,
    badgeLabel: null,
  };
}

export function matchesShopCategory(product: Product, category: string): boolean {
  const normalized = category.trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return true;
  }
  if (product.category.toLowerCase() === normalized) {
    return true;
  }
  if (normalized === 'motorized') {
    const specType = product.specifications?.Type ?? product.specifications?.type ?? '';
    return (
      specType.toLowerCase().includes('motorized') ||
      product.name.toLowerCase().includes('motorized')
    );
  }
  return false;
}
