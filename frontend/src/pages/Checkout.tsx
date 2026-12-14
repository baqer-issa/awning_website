import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError, createOrder, fetchOrderQuote, fetchProducts } from '../api';
import { useCart } from '../context/CartContext';
import {
  calculateEstimatedTaxCents,
  formatCents,
  formatMoney,
  FREE_SHIPPING_THRESHOLD_CENTS,
  getStockInfo,
  parsePriceToCents,
  STANDARD_SHIPPING_CENTS,
  type ApiErrorField,
  type ApiErrorShortage,
  type CustomerInfo,
  type OrderConfirmation,
  type OrderQuote,
  type PaymentMethod,
  type Product,
  type ShippingInfo,
} from '../types';

type CheckoutStep = 1 | 2 | 3;

type CompletedOrderView = {
  order: OrderConfirmation;
  customer: CustomerInfo;
  shipping: ShippingInfo;
  paymentMethod: PaymentMethod;
  paymentLabel: string;
};

type CustomerField = keyof CustomerInfo;
type ShippingField = keyof ShippingInfo;

type CustomerErrors = Partial<Record<CustomerField, string>>;
type ShippingErrors = Partial<Record<ShippingField, string>>;

type SubmitErrorKind =
  | 'insufficient_stock'
  | 'validation'
  | 'product_not_found'
  | 'timeout'
  | 'service_unavailable'
  | 'internal';

const VALIDATION_FIELD_LABELS: Record<string, string> = {
  'customer.first_name': 'First name',
  'customer.last_name': 'Last name',
  'customer.email': 'Email address',
  'customer.phone': 'Phone number',
  'shipping.address': 'Street address',
  'shipping.apartment': 'Apartment or suite',
  'shipping.city': 'City',
  'shipping.state': 'State / Province',
  'shipping.zip_code': 'Postal / ZIP code',
  'shipping.country': 'Country',
  payment_method: 'Payment method',
  items: 'Order items',
};

function classifySubmitError(err: ApiRequestError): SubmitErrorKind {
  if (
    err.isTimeout ||
    err.code === 'NETWORK_OR_TIMEOUT' ||
    err.status === 0 ||
    err.status === 504
  ) {
    return 'timeout';
  }
  if (err.status === 409 || err.code === 'INSUFFICIENT_STOCK') {
    return 'insufficient_stock';
  }
  if (err.status === 422 || err.code === 'VALIDATION_ERROR') {
    return 'validation';
  }
  if (err.status === 404 || err.code === 'PRODUCT_NOT_FOUND') {
    return 'product_not_found';
  }
  if (err.status === 503 || err.code === 'DEPENDENCY_UNAVAILABLE') {
    return 'service_unavailable';
  }
  return 'internal';
}

function extractShortages(err: ApiRequestError | null): ApiErrorShortage[] {
  const raw = err?.details?.shortages;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (entry): entry is ApiErrorShortage =>
      Boolean(entry) &&
      typeof entry.product_id === 'number' &&
      typeof entry.requested === 'number' &&
      typeof entry.available === 'number',
  );
}

function extractValidationFields(err: ApiRequestError | null): ApiErrorField[] {
  const raw = err?.details?.fields;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (entry): entry is ApiErrorField =>
      Boolean(entry) && typeof entry.field === 'string' && typeof entry.message === 'string',
  );
}

function extractMissingProductIds(err: ApiRequestError | null): number[] {
  const raw = err?.details?.product_ids;
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<number>();
  for (const id of raw) {
    if (typeof id === 'number' && Number.isInteger(id)) {
      seen.add(id);
    }
  }
  return Array.from(seen);
}

function normalizeValidationField(field: string): string {
  return field.trim().replace(/^body\./, '');
}

function formatValidationFieldLabel(field: string): string {
  const trimmed = normalizeValidationField(field);
  if (!trimmed) {
    return 'Order detail';
  }
  if (VALIDATION_FIELD_LABELS[trimmed]) {
    return VALIDATION_FIELD_LABELS[trimmed];
  }
  const lastSegment = trimmed.split('.').pop() ?? trimmed;
  return lastSegment
    .replace(/\[\d+\]/g, '')
    .replace(/_/g, ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

function formatShortageSentence(name: string, shortage: ApiErrorShortage): string {
  if (shortage.available <= 0) {
    return `${name}: you requested ${shortage.requested}, but 0 are currently available.`;
  }
  const verb = shortage.available === 1 ? 'is' : 'are';
  return `${name}: you requested ${shortage.requested}, but only ${shortage.available} ${verb} currently available.`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;

const CUSTOMER_FIELD_ORDER: CustomerField[] = ['first_name', 'last_name', 'email', 'phone'];
const SHIPPING_FIELD_ORDER: ShippingField[] = [
  'address',
  'apartment',
  'city',
  'state',
  'zip_code',
  'country',
];

const COUNTRY_OPTIONS: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'US', label: 'US — United States' },
  { code: 'CA', label: 'CA — Canada' },
  { code: 'MX', label: 'MX — Mexico' },
  { code: 'GB', label: 'GB — United Kingdom' },
  { code: 'AU', label: 'AU — Australia' },
];

const CHECKOUT_STEPS: ReadonlyArray<{ step: CheckoutStep; label: string }> = [
  { step: 1, label: '1. Contact' },
  { step: 2, label: '2. Shipping' },
  { step: 3, label: '3. Review & Payment' },
];

const PAYMENT_OPTIONS: ReadonlyArray<{
  value: PaymentMethod;
  label: string;
  description: string;
}> = [
  {
    value: 'DEMO_VISA',
    label: 'Simulated Visa (Demo)',
    description: 'Academic demo payment token — no real card details collected.',
  },
  {
    value: 'DEMO_MASTERCARD',
    label: 'Simulated Mastercard (Demo)',
    description: 'Academic demo payment token — no real card details collected.',
  },
  {
    value: 'DEMO_DISCOVER',
    label: 'Simulated Discover (Demo)',
    description: 'Academic demo payment token — no real card details collected.',
  },
];

function formatShippingDisplay(shippingCost: string): string {
  return shippingCost === '0.00' || Number(shippingCost) === 0
    ? 'Complimentary ($0.00)'
    : formatMoney(shippingCost);
}

const INITIAL_CUSTOMER: CustomerInfo = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
};

const INITIAL_SHIPPING: ShippingInfo = {
  address: '',
  apartment: '',
  city: '',
  state: '',
  zip_code: '',
  country: 'US',
};

export function validateCustomer(customer: CustomerInfo): CustomerErrors {
  const errors: CustomerErrors = {};

  const firstName = customer.first_name.trim();
  if (firstName.length === 0) {
    errors.first_name = 'First name is required.';
  } else if (firstName.length > 100) {
    errors.first_name = 'First name must be 100 characters or fewer.';
  }

  const lastName = customer.last_name.trim();
  if (lastName.length === 0) {
    errors.last_name = 'Last name is required.';
  } else if (lastName.length > 100) {
    errors.last_name = 'Last name must be 100 characters or fewer.';
  }

  const email = customer.email.trim();
  if (email.length === 0) {
    errors.email = 'Email address is required.';
  } else if (email.length > 254) {
    errors.email = 'Email address must be 254 characters or fewer.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address (for example, name@example.com).';
  }

  const phone = customer.phone.trim();
  if (phone.length === 0) {
    errors.phone = 'Phone number is required.';
  } else if (phone.length < 7 || phone.length > 30) {
    errors.phone = 'Phone number must be between 7 and 30 characters.';
  }

  return errors;
}

export function validateShipping(shipping: ShippingInfo): ShippingErrors {
  const errors: ShippingErrors = {};

  const address = shipping.address.trim();
  if (address.length === 0) {
    errors.address = 'Street address is required.';
  } else if (address.length > 200) {
    errors.address = 'Street address must be 200 characters or fewer.';
  }

  const apartment = shipping.apartment.trim();
  if (apartment.length > 100) {
    errors.apartment = 'Apartment or suite must be 100 characters or fewer.';
  }

  const city = shipping.city.trim();
  if (city.length === 0) {
    errors.city = 'City is required.';
  } else if (city.length > 100) {
    errors.city = 'City must be 100 characters or fewer.';
  }

  const state = shipping.state.trim();
  if (state.length === 0) {
    errors.state = 'State or province is required.';
  } else if (state.length > 100) {
    errors.state = 'State or province must be 100 characters or fewer.';
  }

  const zipCode = shipping.zip_code.trim();
  if (zipCode.length === 0) {
    errors.zip_code = 'Postal or ZIP code is required.';
  } else if (zipCode.length < 2 || zipCode.length > 20) {
    errors.zip_code = 'Postal or ZIP code must be between 2 and 20 characters.';
  }

  const country = shipping.country.trim();
  if (!COUNTRY_CODE_PATTERN.test(country)) {
    errors.country = 'Select a valid 2-letter uppercase country code (for example, US or CA).';
  }

  return errors;
}

export function Checkout() {
  const {
    items,
    totalCount,
    adjustmentNotices,
    clearAdjustmentNotices,
    reconcileWithCatalog,
    setQuantity,
    removeItem,
    clearCart,
  } = useCart();

  // Strictly in-memory checkout state — NEVER persisted to localStorage or sessionStorage
  const [step, setStep] = useState<CheckoutStep>(1);
  const [customer, setCustomer] = useState<CustomerInfo>(INITIAL_CUSTOMER);
  const [shipping, setShipping] = useState<ShippingInfo>(INITIAL_SHIPPING);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('DEMO_VISA');
  const [customerErrors, setCustomerErrors] = useState<CustomerErrors>({});
  const [shippingErrors, setShippingErrors] = useState<ShippingErrors>({});

  // Live server quote state (POST /api/orders/quote)
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(() => items.length > 0);
  const [quoteError, setQuoteError] = useState('');
  const [quoteRetryTick, setQuoteRetryTick] = useState(0);

  // Order submission & confirmation state (POST /api/orders)
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<ApiRequestError | null>(null);
  const submitAlertRef = useRef<HTMLDivElement | null>(null);
  const [confirmation, setConfirmation] = useState<CompletedOrderView | null>(null);

  // Live catalog state for thumbnails, stock limits, and fallback summary
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(() => items.length > 0);
  const [catalogError, setCatalogError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Refs for focusing first invalid input on validation failure
  const customerRefs = useRef<Record<CustomerField, HTMLInputElement | null>>({
    first_name: null,
    last_name: null,
    email: null,
    phone: null,
  });

  const shippingRefs = useRef<
    Record<ShippingField, HTMLInputElement | HTMLSelectElement | null>
  >({
    address: null,
    apartment: null,
    city: null,
    state: null,
    zip_code: null,
    country: null,
  });

  useEffect(() => {
    if (items.length === 0 && reloadTick === 0 && catalog.length === 0) {
      setCatalogLoading(false);
      return;
    }

    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError('');

    fetchProducts({ signal: controller.signal })
      .then((products) => {
        setCatalog(products);
        reconcileWithCatalog(products);
        setCatalogLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load current catalog prices and availability.';
        setCatalogError(message);
        setCatalogLoading(false);
      });

    return () => controller.abort();
    // Intentionally triggered on mount and explicit retry (reloadTick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadTick, reconcileWithCatalog]);

  const itemsKey = useMemo(
    () => JSON.stringify(items.map(({ product_id, quantity }) => ({ product_id, quantity }))),
    [items],
  );
  const isReviewStep = step === 3;

  useEffect(() => {
    if (confirmation || items.length === 0) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError('');
      return;
    }

    const controller = new AbortController();
    setQuoteLoading(true);
    setQuoteError('');
    setSubmitError(null);

    fetchOrderQuote(items, controller.signal)
      .then((nextQuote) => {
        setQuote(nextQuote);
        setQuoteLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to calculate your live order quote right now. Please try again.';
        setQuoteError(message);
        setQuoteLoading(false);
      });

    return () => controller.abort();
    // itemsKey captures exact product_id + quantity changes; isReviewStep refreshes on entering Step 3
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, isReviewStep, quoteRetryTick, confirmation]);

  const productMap = useMemo(() => {
    const map = new Map<number, Product>();
    for (const product of catalog) {
      map.set(product.id, product);
    }
    return map;
  }, [catalog]);

  useEffect(() => {
    if (submitError && submitAlertRef.current) {
      submitAlertRef.current.focus();
    }
  }, [submitError]);

  const submitErrorKind = useMemo(
    () => (submitError ? classifySubmitError(submitError) : null),
    [submitError],
  );

  const activeShortages = useMemo(
    () => (submitErrorKind === 'insufficient_stock' ? extractShortages(submitError) : []),
    [submitError, submitErrorKind],
  );

  const shortageByProductId = useMemo(() => {
    const map = new Map<number, ApiErrorShortage>();
    for (const shortage of activeShortages) {
      map.set(shortage.product_id, shortage);
    }
    return map;
  }, [activeShortages]);

  const activeValidationFields = useMemo(
    () => (submitErrorKind === 'validation' ? extractValidationFields(submitError) : []),
    [submitError, submitErrorKind],
  );

  const activeMissingProductIds = useMemo(
    () => (submitErrorKind === 'product_not_found' ? extractMissingProductIds(submitError) : []),
    [submitError, submitErrorKind],
  );

  const missingProductIdSet = useMemo(
    () => new Set<number>(activeMissingProductIds),
    [activeMissingProductIds],
  );

  function resolveProductName(productId: number): string {
    const fromCatalog = productMap.get(productId)?.name;
    if (fromCatalog) {
      return fromCatalog;
    }
    const fromQuote = quote?.lines.find((line) => line.product_id === productId)?.name;
    if (fromQuote) {
      return fromQuote;
    }
    return `Product #${productId}`;
  }

  function handleLineQuantityChange(
    productId: number,
    nextQuantity: number,
    maxAvailable?: number,
  ) {
    setSubmitError(null);
    setQuantity(productId, nextQuantity, maxAvailable);
  }

  function handleLineRemove(productId: number) {
    setSubmitError(null);
    removeItem(productId);
  }

  function handleApplyShortage(shortage: ApiErrorShortage) {
    setSubmitError(null);
    if (shortage.available > 0) {
      setQuantity(shortage.product_id, shortage.available);
    } else {
      removeItem(shortage.product_id);
    }
  }

  function handleApplyAllShortages(shortages: ApiErrorShortage[]) {
    setSubmitError(null);
    for (const shortage of shortages) {
      if (shortage.available > 0) {
        setQuantity(shortage.product_id, shortage.available);
      } else {
        removeItem(shortage.product_id);
      }
    }
  }

  function handleRemoveAllMissingProducts(productIds: number[]) {
    setSubmitError(null);
    for (const productId of productIds) {
      removeItem(productId);
    }
  }

  function handleEditStepFromValidation(targetStep: 1 | 2, fields: ApiErrorField[]) {
    if (targetStep === 1) {
      const nextCustomerErrors: CustomerErrors = {};
      for (const entry of fields) {
        const normalized = normalizeValidationField(entry.field);
        if (normalized.startsWith('customer.')) {
          const key = normalized.slice('customer.'.length) as CustomerField;
          if (CUSTOMER_FIELD_ORDER.includes(key)) {
            nextCustomerErrors[key] = entry.message;
          }
        }
      }
      if (Object.keys(nextCustomerErrors).length > 0) {
        setCustomerErrors((prev) => ({ ...prev, ...nextCustomerErrors }));
      }
    } else {
      const nextShippingErrors: ShippingErrors = {};
      for (const entry of fields) {
        const normalized = normalizeValidationField(entry.field);
        if (normalized.startsWith('shipping.')) {
          const key = normalized.slice('shipping.'.length) as ShippingField;
          if (SHIPPING_FIELD_ORDER.includes(key)) {
            nextShippingErrors[key] = entry.message;
          }
        }
      }
      if (Object.keys(nextShippingErrors).length > 0) {
        setShippingErrors((prev) => ({ ...prev, ...nextShippingErrors }));
      }
    }

    goToStep(targetStep);
  }

  const hydratedLines = useMemo(() => {
    return items.map((item) => {
      const product = productMap.get(item.product_id) ?? null;
      const unitCents = product ? parsePriceToCents(product.price) : 0;
      const lineCents = unitCents * item.quantity;
      return {
        item,
        product,
        unitCents,
        lineCents,
      };
    });
  }, [items, productMap]);

  const subtotalCents = useMemo(
    () => hydratedLines.reduce((sum, line) => sum + line.lineCents, 0),
    [hydratedLines],
  );

  const qualifiesForFreeShipping = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;
  const shippingCents =
    subtotalCents === 0 || qualifiesForFreeShipping ? 0 : STANDARD_SHIPPING_CENTS;
  const estimatedTaxCents = calculateEstimatedTaxCents(subtotalCents);
  const estimatedTotalCents = subtotalCents + shippingCents + estimatedTaxCents;

  function updateCustomerField(field: CustomerField, value: string) {
    setCustomer((prev) => ({ ...prev, [field]: value }));
    if (customerErrors[field]) {
      setCustomerErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function updateShippingField(field: ShippingField, value: string) {
    setShipping((prev) => ({ ...prev, [field]: value }));
    if (shippingErrors[field]) {
      setShippingErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function handleStep1Submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateCustomer(customer);
    setCustomerErrors(errors);

    const firstInvalid = CUSTOMER_FIELD_ORDER.find((field) => Boolean(errors[field]));
    if (firstInvalid) {
      customerRefs.current[firstInvalid]?.focus();
      return;
    }

    setStep(2);
    window.scrollTo(0, 0);
  }

  function handleStep2Submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateShipping(shipping);
    setShippingErrors(errors);

    const firstInvalid = SHIPPING_FIELD_ORDER.find((field) => Boolean(errors[field]));
    if (firstInvalid) {
      shippingRefs.current[firstInvalid]?.focus();
      return;
    }

    setStep(3);
    window.scrollTo(0, 0);
  }

  function goToStep(target: CheckoutStep) {
    if (submitting || submittingRef.current) {
      return;
    }
    // Allow stepping backward directly without losing any in-memory form state
    if (target < step) {
      setSubmitError(null);
      setStep(target);
      window.scrollTo(0, 0);
    }
  }

  async function handlePlaceOrder() {
    if (submittingRef.current) {
      return;
    }
    if (quoteLoading || !quote || Boolean(quoteError) || items.length === 0) {
      return;
    }

    const trimmedCustomer: CustomerInfo = {
      first_name: customer.first_name.trim(),
      last_name: customer.last_name.trim(),
      email: customer.email.trim(),
      phone: customer.phone.trim(),
    };
    const trimmedShipping: ShippingInfo = {
      address: shipping.address.trim(),
      apartment: shipping.apartment.trim(),
      city: shipping.city.trim(),
      state: shipping.state.trim(),
      zip_code: shipping.zip_code.trim(),
      country: shipping.country.trim().toUpperCase(),
    };

    const selectedPaymentOption =
      PAYMENT_OPTIONS.find((option) => option.value === paymentMethod) ?? PAYMENT_OPTIONS[0];

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const order = await createOrder({
        customer: trimmedCustomer,
        shipping: trimmedShipping,
        items: items.map(({ product_id, quantity }) => ({ product_id, quantity })),
        payment_method: paymentMethod,
      });

      setConfirmation({
        order,
        customer: trimmedCustomer,
        shipping: trimmedShipping,
        paymentMethod,
        paymentLabel: selectedPaymentOption.label,
      });

      // Clear cart ONLY on 201 success
      clearCart();

      // Refetch live inventory in the background so local catalog state is up to date
      void fetchProducts()
        .then((products) => {
          setCatalog(products);
        })
        .catch(() => {
          // Non-fatal: navigating to /shop will also fetch fresh inventory
        });

      window.scrollTo(0, 0);
    } catch (err: unknown) {
      // NEVER clear cart on failure (409, 422, 404, 503, 500, timeout/network)
      const apiError =
        err instanceof ApiRequestError
          ? err
          : new ApiRequestError({
              status: 0,
              code: 'NETWORK_OR_TIMEOUT',
              message:
                "We couldn't confirm whether your order was received due to a connection timeout. Your cart has been preserved — please check your order status or wait a moment before trying again.",
              isTimeout: true,
            });

      setSubmitError(apiError);

      // Immediately refresh live inventory on 409/404 without mutating or clearing the cart
      if (
        apiError.status === 409 ||
        apiError.code === 'INSUFFICIENT_STOCK' ||
        apiError.status === 404 ||
        apiError.code === 'PRODUCT_NOT_FOUND'
      ) {
        void fetchProducts()
          .then((products) => {
            setCatalog(products);
          })
          .catch(() => {
            // Non-fatal: shortage details from the 409 response remain visible for recovery
          });
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const adjustmentBanner =
    adjustmentNotices.length > 0 ? (
      <div role="status" aria-live="polite" className="cart-banner">
        <div className="cart-banner-body">
          <strong>Your cart was updated based on live availability:</strong>
          <ul>
            {adjustmentNotices.map((notice) => (
              <li key={`${notice.product_id}-${notice.message}`}>{notice.message}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          className="cart-banner-dismiss"
          onClick={clearAdjustmentNotices}
          aria-label="Dismiss cart update notice"
        >
          ×
        </button>
      </div>
    ) : null;

  if (confirmation) {
    const { order, customer: confirmedCustomer, shipping: confirmedShipping, paymentLabel } =
      confirmation;

    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <Link to="/shop">Shop</Link> /{' '}
          <span aria-current="page">Order Confirmation</span>
        </nav>

        <div className="confirmation-shell">
          <header className="confirmation-hero">
            <p className="eyebrow">Order Confirmed</p>
            <h1>Thank you, {confirmedCustomer.first_name}.</h1>
            <p className="confirmation-lead">
              Your ShadeCraft order has been confirmed and reserved from live inventory. Please
              keep your confirmation and payment references for your records.
            </p>
          </header>

          <dl className="confirmation-meta-grid" aria-label="Order confirmation references">
            <div className="confirmation-meta-card">
              <dt>Confirmation number</dt>
              <dd className="confirmation-code" data-testid="confirmation-number">
                {order.confirmation_number}
              </dd>
            </div>
            <div className="confirmation-meta-card">
              <dt>Payment reference</dt>
              <dd className="confirmation-code" data-testid="payment-reference">
                {order.payment_reference}
              </dd>
            </div>
            <div className="confirmation-meta-card">
              <dt>Payment method</dt>
              <dd>
                <span className="confirmation-payment-badge">{paymentLabel}</span>
                <span className="confirmation-payment-note">
                  Simulated demo checkout — no real card charged
                </span>
              </dd>
            </div>
          </dl>

          <div className="confirmation-grid">
            <section
              className="confirmation-card"
              aria-labelledby="confirmation-items-heading"
            >
              <h2 id="confirmation-items-heading">Order summary</h2>
              <ul className="confirmation-items-list" aria-label="Purchased items">
                {order.lines.map((line) => (
                  <li key={line.product_id} className="confirmation-item-row">
                    <div className="confirmation-item-main">
                      <p className="confirmation-item-name">{line.name}</p>
                      <p className="confirmation-item-meta">
                        Qty {line.quantity} · {formatMoney(line.unit_price)} each
                      </p>
                    </div>
                    <strong className="confirmation-item-total">
                      {formatMoney(line.line_total)}
                    </strong>
                  </li>
                ))}
              </ul>

              <dl className="summary-lines confirmation-totals" aria-label="Confirmed order totals">
                <div className="summary-line">
                  <dt>Subtotal</dt>
                  <dd>{formatMoney(order.subtotal)}</dd>
                </div>
                <div className="summary-line">
                  <dt>Shipping</dt>
                  <dd>{formatShippingDisplay(order.shipping_cost)}</dd>
                </div>
                <div className="summary-line">
                  <dt>Tax (7.5%)</dt>
                  <dd>{formatMoney(order.tax)}</dd>
                </div>
                <div className="summary-line summary-total">
                  <dt>Total</dt>
                  <dd>{formatMoney(order.total)}</dd>
                </div>
              </dl>
            </section>

            <section
              className="confirmation-card"
              aria-labelledby="confirmation-delivery-heading"
            >
              <h2 id="confirmation-delivery-heading">Delivery &amp; contact</h2>
              <div className="confirmation-detail-group">
                <h3>Contact</h3>
                <p>
                  {confirmedCustomer.first_name} {confirmedCustomer.last_name}
                </p>
                <p className="confirmation-wrap-text">{confirmedCustomer.email}</p>
                <p>{confirmedCustomer.phone}</p>
              </div>

              <div className="confirmation-detail-group">
                <h3>Shipping address</h3>
                <p>
                  {confirmedShipping.address}
                  {confirmedShipping.apartment ? `, ${confirmedShipping.apartment}` : ''}
                </p>
                <p>
                  {confirmedShipping.city}, {confirmedShipping.state}{' '}
                  {confirmedShipping.zip_code} ({confirmedShipping.country})
                </p>
              </div>

              <div className="confirmation-detail-group">
                <h3>Estimated delivery</h3>
                <p>5–8 business days via ShadeCraft freight carrier.</p>
              </div>
            </section>
          </div>

          <div className="confirmation-actions">
            <Link className="button" to="/shop">
              Continue Shopping
            </Link>
            <Link className="button outline" to="/">
              Return to Home
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <Link to="/cart">Cart</Link> /{' '}
          <span aria-current="page">Checkout</span>
        </nav>
        {adjustmentBanner}
        <div className="empty cart-empty">
          <p className="eyebrow">Checkout</p>
          <h1>Your cart is empty.</h1>
          <p>
            Add an awning to your cart before starting checkout. Your contact and shipping
            details are never stored in browser storage.
          </p>
          <Link className="button" to="/shop">
            Explore the collection
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="container section">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link to="/">Home</Link> / <Link to="/cart">Cart</Link> /{' '}
        <span aria-current="page">Checkout</span>
      </nav>

      <div className="checkout-header">
        <div>
          <p className="eyebrow">Checkout</p>
          <h1>Complete your order</h1>
        </div>
        <nav aria-label="Checkout steps" className="checkout-stepper">
          <ol className="checkout-steps">
            {CHECKOUT_STEPS.map(({ step: stepNum, label }) => {
              const isCurrent = step === stepNum;
              const isCompleted = step > stepNum;
              return (
                <li
                  key={stepNum}
                  className={`checkout-step${isCurrent ? ' is-active' : ''}${
                    isCompleted ? ' is-completed' : ''
                  }`}
                  aria-current={isCurrent ? 'step' : undefined}
                >
                  {isCompleted ? (
                    <button
                      type="button"
                      className="checkout-step-btn"
                      onClick={() => goToStep(stepNum)}
                      disabled={submitting}
                    >
                      {label}
                    </button>
                  ) : (
                    <span className="checkout-step-label">{label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {adjustmentBanner}

      <div className="checkout-layout">
        <div className="checkout-main">
          {step === 1 && (
            <form
              className="checkout-card"
              onSubmit={handleStep1Submit}
              noValidate
              aria-labelledby="checkout-step1-heading"
            >
              <div className="checkout-section-head">
                <h2 id="checkout-step1-heading">Contact information</h2>
                <p className="checkout-subtitle">
                  Let’s start with your contact details so we can send your order confirmation.
                </p>
              </div>

              <div className="form-grid-two">
                <div className="form-field">
                  <label htmlFor="checkout-first-name">
                    First name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={(el) => {
                      customerRefs.current.first_name = el;
                    }}
                    id="checkout-first-name"
                    name="first_name"
                    type="text"
                    autoComplete="given-name"
                    required
                    maxLength={100}
                    value={customer.first_name}
                    onChange={(e) => updateCustomerField('first_name', e.target.value)}
                    aria-invalid={Boolean(customerErrors.first_name)}
                    aria-describedby={
                      customerErrors.first_name ? 'checkout-first-name-error' : undefined
                    }
                    placeholder="Alex"
                  />
                  {customerErrors.first_name && (
                    <span
                      id="checkout-first-name-error"
                      role="alert"
                      className="field-error"
                    >
                      {customerErrors.first_name}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="checkout-last-name">
                    Last name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={(el) => {
                      customerRefs.current.last_name = el;
                    }}
                    id="checkout-last-name"
                    name="last_name"
                    type="text"
                    autoComplete="family-name"
                    required
                    maxLength={100}
                    value={customer.last_name}
                    onChange={(e) => updateCustomerField('last_name', e.target.value)}
                    aria-invalid={Boolean(customerErrors.last_name)}
                    aria-describedby={
                      customerErrors.last_name ? 'checkout-last-name-error' : undefined
                    }
                    placeholder="Morgan"
                  />
                  {customerErrors.last_name && (
                    <span
                      id="checkout-last-name-error"
                      role="alert"
                      className="field-error"
                    >
                      {customerErrors.last_name}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="checkout-email">
                  Email address <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={(el) => {
                    customerRefs.current.email = el;
                  }}
                  id="checkout-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={customer.email}
                  onChange={(e) => updateCustomerField('email', e.target.value)}
                  aria-invalid={Boolean(customerErrors.email)}
                  aria-describedby={
                    customerErrors.email ? 'checkout-email-error' : undefined
                  }
                  placeholder="alex.morgan@example.com"
                />
                {customerErrors.email && (
                  <span id="checkout-email-error" role="alert" className="field-error">
                    {customerErrors.email}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="checkout-phone">
                  Phone number <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={(el) => {
                    customerRefs.current.phone = el;
                  }}
                  id="checkout-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  maxLength={30}
                  value={customer.phone}
                  onChange={(e) => updateCustomerField('phone', e.target.value)}
                  aria-invalid={Boolean(customerErrors.phone)}
                  aria-describedby={
                    customerErrors.phone
                      ? 'checkout-phone-error checkout-phone-hint'
                      : 'checkout-phone-hint'
                  }
                  placeholder="(555) 010-2040"
                />
                <span id="checkout-phone-hint" className="field-hint">
                  Used for freight delivery coordination (7–30 characters).
                </span>
                {customerErrors.phone && (
                  <span id="checkout-phone-error" role="alert" className="field-error">
                    {customerErrors.phone}
                  </span>
                )}
              </div>

              <div className="checkout-actions">
                <Link to="/cart" className="back-link">
                  ← Return to cart
                </Link>
                <button type="submit" className="button checkout-primary-btn">
                  Continue to Shipping
                </button>
              </div>
            </form>
          )}

          {step === 2 && (
            <form
              className="checkout-card"
              onSubmit={handleStep2Submit}
              noValidate
              aria-labelledby="checkout-step2-heading"
            >
              <div className="checkout-section-head">
                <h2 id="checkout-step2-heading">Shipping address</h2>
                <p className="checkout-subtitle">
                  Where should we deliver your ShadeCraft awning? Estimated delivery: 5–8
                  business days.
                </p>
              </div>

              <div className="form-field">
                <label htmlFor="checkout-address">
                  Street address <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={(el) => {
                    shippingRefs.current.address = el;
                  }}
                  id="checkout-address"
                  name="address"
                  type="text"
                  autoComplete="street-address"
                  required
                  maxLength={200}
                  value={shipping.address}
                  onChange={(e) => updateShippingField('address', e.target.value)}
                  aria-invalid={Boolean(shippingErrors.address)}
                  aria-describedby={
                    shippingErrors.address ? 'checkout-address-error' : undefined
                  }
                  placeholder="120 Garden Lane"
                />
                {shippingErrors.address && (
                  <span id="checkout-address-error" role="alert" className="field-error">
                    {shippingErrors.address}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="checkout-apartment">Apartment, suite, etc. (optional)</label>
                <input
                  ref={(el) => {
                    shippingRefs.current.apartment = el;
                  }}
                  id="checkout-apartment"
                  name="apartment"
                  type="text"
                  autoComplete="address-line2"
                  maxLength={100}
                  value={shipping.apartment}
                  onChange={(e) => updateShippingField('apartment', e.target.value)}
                  aria-invalid={Boolean(shippingErrors.apartment)}
                  aria-describedby={
                    shippingErrors.apartment ? 'checkout-apartment-error' : undefined
                  }
                  placeholder="Suite 200"
                />
                {shippingErrors.apartment && (
                  <span id="checkout-apartment-error" role="alert" className="field-error">
                    {shippingErrors.apartment}
                  </span>
                )}
              </div>

              <div className="form-grid-two">
                <div className="form-field">
                  <label htmlFor="checkout-city">
                    City <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={(el) => {
                      shippingRefs.current.city = el;
                    }}
                    id="checkout-city"
                    name="city"
                    type="text"
                    autoComplete="address-level2"
                    required
                    maxLength={100}
                    value={shipping.city}
                    onChange={(e) => updateShippingField('city', e.target.value)}
                    aria-invalid={Boolean(shippingErrors.city)}
                    aria-describedby={
                      shippingErrors.city ? 'checkout-city-error' : undefined
                    }
                    placeholder="Columbus"
                  />
                  {shippingErrors.city && (
                    <span id="checkout-city-error" role="alert" className="field-error">
                      {shippingErrors.city}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="checkout-state">
                    State / Province <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={(el) => {
                      shippingRefs.current.state = el;
                    }}
                    id="checkout-state"
                    name="state"
                    type="text"
                    autoComplete="address-level1"
                    required
                    maxLength={100}
                    value={shipping.state}
                    onChange={(e) => updateShippingField('state', e.target.value)}
                    aria-invalid={Boolean(shippingErrors.state)}
                    aria-describedby={
                      shippingErrors.state ? 'checkout-state-error' : undefined
                    }
                    placeholder="OH"
                  />
                  {shippingErrors.state && (
                    <span id="checkout-state-error" role="alert" className="field-error">
                      {shippingErrors.state}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid-two">
                <div className="form-field">
                  <label htmlFor="checkout-zip-code">
                    Postal / ZIP code <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={(el) => {
                      shippingRefs.current.zip_code = el;
                    }}
                    id="checkout-zip-code"
                    name="zip_code"
                    type="text"
                    autoComplete="postal-code"
                    required
                    maxLength={20}
                    value={shipping.zip_code}
                    onChange={(e) => updateShippingField('zip_code', e.target.value)}
                    aria-invalid={Boolean(shippingErrors.zip_code)}
                    aria-describedby={
                      shippingErrors.zip_code ? 'checkout-zip-code-error' : undefined
                    }
                    placeholder="43210"
                  />
                  {shippingErrors.zip_code && (
                    <span id="checkout-zip-code-error" role="alert" className="field-error">
                      {shippingErrors.zip_code}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="checkout-country">
                    Country <span aria-hidden="true">*</span>
                  </label>
                  <select
                    ref={(el) => {
                      shippingRefs.current.country = el;
                    }}
                    id="checkout-country"
                    name="country"
                    autoComplete="country"
                    required
                    value={shipping.country}
                    onChange={(e) =>
                      updateShippingField('country', e.target.value.toUpperCase())
                    }
                    aria-invalid={Boolean(shippingErrors.country)}
                    aria-describedby={
                      shippingErrors.country ? 'checkout-country-error' : undefined
                    }
                  >
                    {COUNTRY_OPTIONS.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {shippingErrors.country && (
                    <span id="checkout-country-error" role="alert" className="field-error">
                      {shippingErrors.country}
                    </span>
                  )}
                </div>
              </div>

              <div className="checkout-actions">
                <button
                  type="button"
                  className="button outline"
                  onClick={() => goToStep(1)}
                >
                  Back
                </button>
                <button type="submit" className="button checkout-primary-btn">
                  Continue to Review &amp; Payment
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="checkout-card" aria-labelledby="checkout-step3-heading">
              <div className="checkout-section-head">
                <h2 id="checkout-step3-heading">Review &amp; Payment</h2>
                <p className="checkout-subtitle">
                  Confirm your details, review your live server quote, and choose a simulated
                  payment method.
                </p>
              </div>

              <div className="checkout-review-blocks">
                <div className="checkout-review-block">
                  <div className="checkout-review-block-head">
                    <h3>Contact information</h3>
                    <button
                      type="button"
                      className="checkout-edit-btn"
                      onClick={() => goToStep(1)}
                      disabled={submitting}
                      aria-label="Edit contact information"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="checkout-review-text">
                    {customer.first_name.trim()} {customer.last_name.trim()}
                  </p>
                  <p className="checkout-review-text">
                    {customer.email.trim()} · {customer.phone.trim()}
                  </p>
                </div>

                <div className="checkout-review-block">
                  <div className="checkout-review-block-head">
                    <h3>Shipping address</h3>
                    <button
                      type="button"
                      className="checkout-edit-btn"
                      onClick={() => goToStep(2)}
                      disabled={submitting}
                      aria-label="Edit shipping address"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="checkout-review-text">
                    {shipping.address.trim()}
                    {shipping.apartment.trim() ? `, ${shipping.apartment.trim()}` : ''}
                  </p>
                  <p className="checkout-review-text">
                    {shipping.city.trim()}, {shipping.state.trim()} {shipping.zip_code.trim()}{' '}
                    ({shipping.country.trim()})
                  </p>
                </div>
              </div>

              <section
                className="checkout-review-section"
                aria-labelledby="checkout-order-review-heading"
              >
                <div className="checkout-quote-head">
                  <h3 id="checkout-order-review-heading">Order review</h3>
                  <span className="checkout-quote-badge">Live server quote</span>
                </div>

                {quoteLoading && !quote ? (
                  <div role="status" aria-live="polite" className="checkout-quote-loading">
                    <p className="checkout-quote-status">Calculating live order quote…</p>
                    <div className="skeleton-line" aria-hidden="true" />
                    <div className="skeleton-line short" aria-hidden="true" />
                    <div className="skeleton-line" aria-hidden="true" />
                  </div>
                ) : quoteError ? (
                  <div role="alert" className="checkout-quote-error">
                    <p>{quoteError}</p>
                    <button
                      type="button"
                      className="button outline"
                      onClick={() => setQuoteRetryTick((tick) => tick + 1)}
                    >
                      Retry quote
                    </button>
                  </div>
                ) : quote ? (
                  <>
                    {quoteLoading && (
                      <p role="status" aria-live="polite" className="checkout-quote-updating">
                        Updating live quote…
                      </p>
                    )}

                    <ul className="checkout-quote-list" aria-label="Quoted order items">
                      {quote.lines.map((line) => {
                        const product = productMap.get(line.product_id) ?? null;
                        const maxAvailable = product?.available_quantity;
                        const atMaxStock =
                          maxAvailable !== undefined && line.quantity >= maxAvailable;
                        const stockInfo = product
                          ? getStockInfo(product.available_quantity)
                          : null;
                        const shortage = shortageByProductId.get(line.product_id) ?? null;
                        const isMissingProduct = missingProductIdSet.has(line.product_id);

                        return (
                          <li
                            key={line.product_id}
                            className={`checkout-quote-row${shortage ? ' is-shortage' : ''}${
                              isMissingProduct ? ' is-missing' : ''
                            }`}
                            data-product-id={line.product_id}
                            data-shortage={shortage ? 'true' : undefined}
                          >
                            <div className="checkout-quote-item-main">
                              {product && (
                                <div className="checkout-quote-thumb">
                                  <img src={product.image_url} alt={product.name} />
                                </div>
                              )}
                              <div className="checkout-quote-item-info">
                                <p className="checkout-quote-item-name">{line.name}</p>
                                <p className="checkout-quote-item-unit">
                                  {formatMoney(line.unit_price)} each
                                </p>
                                {stockInfo && (
                                  <p
                                    className={`checkout-quote-item-stock stock-text-${stockInfo.level}`}
                                  >
                                    {stockInfo.label}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="checkout-quote-controls">
                              <div className="qty-control cart-qty-control">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleLineQuantityChange(
                                      line.product_id,
                                      line.quantity - 1,
                                      maxAvailable,
                                    )
                                  }
                                  disabled={submitting || line.quantity <= 1}
                                  aria-label={`Decrease quantity of ${line.name}`}
                                >
                                  −
                                </button>
                                <span
                                  className="cart-qty-value"
                                  aria-live="polite"
                                  aria-label={`Quantity of ${line.name}: ${line.quantity}`}
                                >
                                  {line.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleLineQuantityChange(
                                      line.product_id,
                                      line.quantity + 1,
                                      maxAvailable,
                                    )
                                  }
                                  disabled={submitting || atMaxStock}
                                  aria-label={`Increase quantity of ${line.name}`}
                                >
                                  +
                                </button>
                              </div>
                              <button
                                type="button"
                                className="cart-remove-btn"
                                onClick={() => handleLineRemove(line.product_id)}
                                disabled={submitting}
                                aria-label={`Remove ${line.name} from order`}
                              >
                                Remove
                              </button>
                            </div>

                            <div className="checkout-quote-line-total">
                              <strong>{formatMoney(line.line_total)}</strong>
                            </div>

                            {shortage && (
                              <div className="checkout-row-shortage">
                                <p className="checkout-row-shortage-text">
                                  {formatShortageSentence(line.name, shortage)}
                                </p>
                                <button
                                  type="button"
                                  className="button outline checkout-recovery-btn"
                                  onClick={() => handleApplyShortage(shortage)}
                                  disabled={submitting}
                                >
                                  {shortage.available > 0
                                    ? `Update to ${shortage.available} available`
                                    : 'Remove unavailable item'}
                                </button>
                              </div>
                            )}

                            {!shortage && isMissingProduct && (
                              <div className="checkout-row-shortage">
                                <p className="checkout-row-shortage-text">
                                  {line.name} is no longer available in our catalog.
                                </p>
                                <button
                                  type="button"
                                  className="button outline checkout-recovery-btn"
                                  onClick={() => handleLineRemove(line.product_id)}
                                  disabled={submitting}
                                >
                                  Remove unavailable item
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    <dl
                      className="summary-lines checkout-quote-totals"
                      aria-label="Quoted order totals"
                    >
                      <div className="summary-line">
                        <dt>Subtotal</dt>
                        <dd>{formatMoney(quote.subtotal)}</dd>
                      </div>
                      <div className="summary-line">
                        <dt>Shipping</dt>
                        <dd>{formatShippingDisplay(quote.shipping_cost)}</dd>
                      </div>
                      <div className="summary-line">
                        <dt>Tax (7.5%)</dt>
                        <dd>{formatMoney(quote.tax)}</dd>
                      </div>
                      <div className="summary-line summary-total">
                        <dt>Total</dt>
                        <dd>{formatMoney(quote.total)}</dd>
                      </div>
                    </dl>
                  </>
                ) : null}
              </section>

              <fieldset className="payment-fieldset">
                <legend className="payment-legend">Simulated payment method</legend>
                <p className="payment-demo-notice">
                  Simulated academic checkout — no real card details are collected or charged.
                </p>

                <div className="payment-options">
                  {PAYMENT_OPTIONS.map((option) => {
                    const isSelected = paymentMethod === option.value;
                    const inputId = `payment-method-${option.value.toLowerCase()}`;
                    return (
                      <label
                        key={option.value}
                        htmlFor={inputId}
                        className={`payment-option${isSelected ? ' is-selected' : ''}`}
                      >
                        <input
                          id={inputId}
                          type="radio"
                          name="payment_method"
                          value={option.value}
                          checked={isSelected}
                          disabled={submitting}
                          onChange={() => {
                            setPaymentMethod(option.value);
                            setSubmitError(null);
                          }}
                        />
                        <span className="payment-option-body">
                          <span className="payment-option-label">{option.label}</span>
                          <span className="payment-option-desc">{option.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {submitError && (
                <div
                  ref={submitAlertRef}
                  tabIndex={-1}
                  role="alert"
                  className={`checkout-submit-error${
                    submitErrorKind === 'timeout' ? ' is-timeout' : ''
                  }`}
                  data-error-code={submitError.code}
                  data-error-kind={submitErrorKind ?? undefined}
                >
                  {submitErrorKind === 'insufficient_stock' && (
                    <>
                      <strong className="checkout-error-title">
                        Inventory changed — unable to place order
                      </strong>
                      <p>
                        Some items in your cart no longer have enough stock to fulfill your request.
                        Your cart has been preserved and live availability has been refreshed.
                      </p>
                      {activeShortages.length > 0 ? (
                        <ul className="checkout-error-list" aria-label="Affected items">
                          {activeShortages.map((shortage) => {
                            const productName = resolveProductName(shortage.product_id);
                            return (
                              <li
                                key={shortage.product_id}
                                className="checkout-error-list-item"
                              >
                                <span>{formatShortageSentence(productName, shortage)}</span>
                                <button
                                  type="button"
                                  className="button outline checkout-recovery-btn"
                                  onClick={() => handleApplyShortage(shortage)}
                                  disabled={submitting}
                                >
                                  {shortage.available > 0
                                    ? `Update to ${shortage.available} available`
                                    : 'Remove unavailable item'}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p>{submitError.message}</p>
                      )}
                      <div className="checkout-error-actions">
                        {activeShortages.length > 1 && (
                          <button
                            type="button"
                            className="button checkout-recovery-btn"
                            onClick={() => handleApplyAllShortages(activeShortages)}
                            disabled={submitting}
                          >
                            Apply all stock adjustments
                          </button>
                        )}
                        <Link to="/cart" className="button outline checkout-recovery-btn">
                          Return to Cart
                        </Link>
                      </div>
                    </>
                  )}

                  {submitErrorKind === 'validation' && (
                    <>
                      <strong className="checkout-error-title">
                        Please review your order details
                      </strong>
                      <p>
                        Some required details need attention before we can place your order. Your
                        cart and form entries have been preserved.
                      </p>
                      {activeValidationFields.length > 0 ? (
                        <ul className="checkout-error-list" aria-label="Validation issues">
                          {activeValidationFields.map((entry, idx) => (
                            <li
                              key={`${entry.field}-${idx}`}
                              className="checkout-error-bullet-item"
                            >
                              <strong>{formatValidationFieldLabel(entry.field)}:</strong>{' '}
                              {entry.message}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>{submitError.message}</p>
                      )}
                      {activeValidationFields.some((entry) => {
                        const f = normalizeValidationField(entry.field);
                        return (
                          f === 'customer' ||
                          f.startsWith('customer.') ||
                          f === 'shipping' ||
                          f.startsWith('shipping.') ||
                          f === 'items' ||
                          f.startsWith('items.')
                        );
                      }) && (
                        <div className="checkout-error-actions">
                          {activeValidationFields.some((entry) => {
                            const f = normalizeValidationField(entry.field);
                            return f === 'customer' || f.startsWith('customer.');
                          }) && (
                            <button
                              type="button"
                              className="button outline checkout-recovery-btn"
                              onClick={() =>
                                handleEditStepFromValidation(1, activeValidationFields)
                              }
                              disabled={submitting}
                            >
                              Edit Contact
                            </button>
                          )}
                          {activeValidationFields.some((entry) => {
                            const f = normalizeValidationField(entry.field);
                            return f === 'shipping' || f.startsWith('shipping.');
                          }) && (
                            <button
                              type="button"
                              className="button outline checkout-recovery-btn"
                              onClick={() =>
                                handleEditStepFromValidation(2, activeValidationFields)
                              }
                              disabled={submitting}
                            >
                              Edit Shipping
                            </button>
                          )}
                          {activeValidationFields.some((entry) => {
                            const f = normalizeValidationField(entry.field);
                            return f === 'items' || f.startsWith('items.');
                          }) && (
                            <Link to="/cart" className="button outline checkout-recovery-btn">
                              Return to Cart
                            </Link>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {submitErrorKind === 'product_not_found' && (
                    <>
                      <strong className="checkout-error-title">
                        One or more items are no longer available
                      </strong>
                      <p>
                        Your cart has been preserved. Remove the unavailable items below or return
                        to your cart to continue.
                      </p>
                      {activeMissingProductIds.length > 0 ? (
                        <ul className="checkout-error-list" aria-label="Unavailable products">
                          {activeMissingProductIds.map((productId) => {
                            const productName = resolveProductName(productId);
                            const displayName =
                              productName === `Product #${productId}`
                                ? productName
                                : `${productName} (#${productId})`;
                            const isInCart = items.some((item) => item.product_id === productId);
                            return (
                              <li key={productId} className="checkout-error-list-item">
                                <span>{displayName} could not be found in the live catalog.</span>
                                {isInCart && (
                                  <button
                                    type="button"
                                    className="button outline checkout-recovery-btn"
                                    onClick={() => handleLineRemove(productId)}
                                    disabled={submitting}
                                  >
                                    Remove unavailable item
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p>{submitError.message}</p>
                      )}
                      <div className="checkout-error-actions">
                        {activeMissingProductIds.filter((id) =>
                          items.some((item) => item.product_id === id),
                        ).length > 1 && (
                          <button
                            type="button"
                            className="button checkout-recovery-btn"
                            onClick={() => handleRemoveAllMissingProducts(activeMissingProductIds)}
                            disabled={submitting}
                          >
                            Remove all unavailable items
                          </button>
                        )}
                        <Link to="/cart" className="button outline checkout-recovery-btn">
                          Return to Cart
                        </Link>
                      </div>
                    </>
                  )}

                  {submitErrorKind === 'timeout' && (
                    <>
                      <strong className="checkout-error-title">
                        Connection timeout — order status uncertain
                      </strong>
                      <p>
                        We couldn&apos;t confirm whether your order was received due to a
                        connection timeout. Your cart has been preserved — please check your order
                        status or wait a moment before trying again.
                      </p>
                      <p className="checkout-error-subnote">
                        We did not automatically resubmit your order to avoid duplicate orders.
                      </p>
                      <div className="checkout-error-actions">
                        <Link to="/cart" className="button outline checkout-recovery-btn">
                          Return to Cart
                        </Link>
                      </div>
                    </>
                  )}

                  {submitErrorKind === 'service_unavailable' && (
                    <>
                      <strong className="checkout-error-title">
                        Order service temporarily unavailable
                      </strong>
                      <p>
                        Our inventory or order service is temporarily unavailable, so no order was
                        placed. Your cart has been preserved — please wait a moment and click Place
                        Order when you are ready to try again.
                      </p>
                      <div className="checkout-error-actions">
                        <Link to="/cart" className="button outline checkout-recovery-btn">
                          Return to Cart
                        </Link>
                      </div>
                    </>
                  )}

                  {submitErrorKind === 'internal' && (
                    <>
                      <strong className="checkout-error-title">
                        Unable to complete your order right now
                      </strong>
                      <p>
                        Something went wrong while processing your order, and no order was
                        confirmed. Your cart has been preserved — please wait a moment and click
                        Place Order to try again.
                      </p>
                      <div className="checkout-error-actions">
                        <Link to="/cart" className="button outline checkout-recovery-btn">
                          Return to Cart
                        </Link>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="checkout-actions">
                <button
                  type="button"
                  className="button outline"
                  onClick={() => goToStep(2)}
                  disabled={submitting}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="button checkout-primary-btn"
                  onClick={handlePlaceOrder}
                  disabled={submitting || quoteLoading || !quote || Boolean(quoteError)}
                  aria-busy={submitting ? 'true' : undefined}
                >
                  {submitting ? 'Placing order…' : 'Place Order'}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="cart-summary checkout-summary" aria-label="Your order">
          <div className="checkout-summary-head">
            <h2>Your order</h2>
            <Link to="/cart" className="checkout-edit-link">
              Edit cart ({totalCount})
            </Link>
          </div>

          {catalogLoading && !quote ? (
            <div role="status" aria-live="polite" className="checkout-summary-loading">
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
              <div className="skeleton-line" />
            </div>
          ) : catalogError && !quote ? (
            <div role="alert" className="checkout-summary-error">
              <p>{catalogError}</p>
              <button
                type="button"
                className="button outline"
                onClick={() => setReloadTick((tick) => tick + 1)}
              >
                Retry summary
              </button>
            </div>
          ) : quote ? (
            <>
              <ul className="checkout-summary-list">
                {quote.lines.map((line) => {
                  const product = productMap.get(line.product_id) ?? null;
                  return (
                    <li key={line.product_id} className="checkout-summary-item">
                      {product && (
                        <div className="checkout-summary-thumb">
                          <img src={product.image_url} alt={product.name} />
                        </div>
                      )}
                      <div className="checkout-summary-meta">
                        <p className="checkout-summary-name">{line.name}</p>
                        <p className="checkout-summary-qty">
                          Qty {line.quantity} · {formatMoney(line.unit_price)} each
                        </p>
                      </div>
                      <div className="checkout-summary-price">
                        {formatMoney(line.line_total)}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <dl className="summary-lines">
                <div className="summary-line">
                  <dt>Subtotal</dt>
                  <dd>{formatMoney(quote.subtotal)}</dd>
                </div>
                <div className="summary-line">
                  <dt>Shipping</dt>
                  <dd>{formatShippingDisplay(quote.shipping_cost)}</dd>
                </div>
                <div className="summary-line">
                  <dt>Tax (7.5%)</dt>
                  <dd>{formatMoney(quote.tax)}</dd>
                </div>
                <div className="summary-line summary-total">
                  <dt>Total</dt>
                  <dd>{formatMoney(quote.total)}</dd>
                </div>
              </dl>

              <p className="summary-secure-note">
                {quoteLoading
                  ? 'Updating live server quote…'
                  : 'Estimated delivery: 5–8 business days · Verified live server quote'}
              </p>
            </>
          ) : (
            <>
              <ul className="checkout-summary-list">
                {hydratedLines.map(({ item, product, lineCents }) => (
                  <li key={item.product_id} className="checkout-summary-item">
                    {product ? (
                      <>
                        <div className="checkout-summary-thumb">
                          <img src={product.image_url} alt={product.name} />
                        </div>
                        <div className="checkout-summary-meta">
                          <p className="checkout-summary-name">{product.name}</p>
                          <p className="checkout-summary-qty">
                            Qty {item.quantity} · {formatMoney(product.price)} each
                          </p>
                        </div>
                        <div className="checkout-summary-price">
                          {formatCents(lineCents)}
                        </div>
                      </>
                    ) : (
                      <div className="checkout-summary-meta">
                        <p className="checkout-summary-name">Product #{item.product_id}</p>
                        <p className="checkout-summary-qty">Qty {item.quantity}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              <dl className="summary-lines">
                <div className="summary-line">
                  <dt>Subtotal</dt>
                  <dd>{formatCents(subtotalCents)}</dd>
                </div>
                <div className="summary-line">
                  <dt>Estimated shipping</dt>
                  <dd>
                    {qualifiesForFreeShipping
                      ? 'Complimentary ($0.00)'
                      : formatCents(shippingCents)}
                  </dd>
                </div>
                <div className="summary-line">
                  <dt>Estimated tax (7.5%)</dt>
                  <dd>{formatCents(estimatedTaxCents)}</dd>
                </div>
                <div className="summary-line summary-total">
                  <dt>Estimated total</dt>
                  <dd>{formatCents(estimatedTotalCents)}</dd>
                </div>
              </dl>

              <p className="summary-secure-note">
                {quoteLoading
                  ? 'Calculating live server quote…'
                  : 'Estimated delivery: 5–8 business days · Final totals confirmed via live quote'}
              </p>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
