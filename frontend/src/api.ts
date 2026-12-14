import type {
  ApiErrorEnvelope,
  CartItem,
  OrderConfirmation,
  OrderCreatePayload,
  OrderQuote,
  Product,
} from './types';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: ApiErrorEnvelope['details'];

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: ApiErrorEnvelope['details'],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  details?: ApiErrorEnvelope['details'];
  isTimeout?: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: ApiErrorEnvelope['details'];
    isTimeout?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiRequestError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.isTimeout = params.isTimeout;
  }
}

async function parseErrorResponse(
  response: Response,
  fallbackMessage: string,
): Promise<ApiClientError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    const message =
      typeof data?.message === 'string' && data.message.trim().length > 0
        ? data.message
        : fallbackMessage;
    return new ApiClientError(message, response.status, data?.code, data?.details);
  } catch {
    return new ApiClientError(fallbackMessage, response.status);
  }
}

async function parseApiRequestError(
  response: Response,
  fallbackMessage: string,
): Promise<ApiRequestError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    const code =
      typeof data?.code === 'string' && data.code.trim().length > 0
        ? data.code
        : `HTTP_${response.status}`;
    const message =
      typeof data?.message === 'string' && data.message.trim().length > 0
        ? data.message
        : fallbackMessage;
    return new ApiRequestError({
      status: response.status,
      code,
      message,
      details: data?.details,
      isTimeout: response.status === 504,
    });
  } catch {
    return new ApiRequestError({
      status: response.status,
      code: response.status === 504 ? 'NETWORK_OR_TIMEOUT' : `HTTP_${response.status}`,
      message: fallbackMessage,
      isTimeout: response.status === 504,
    });
  }
}

export async function fetchProducts(options?: {
  name?: string;
  signal?: AbortSignal;
}): Promise<Product[]> {
  const trimmedName = options?.name?.trim() ?? '';
  const url = trimmedName
    ? `/api/products?name=${encodeURIComponent(trimmedName)}`
    : '/api/products';

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: options?.signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(
      response,
      'Our collection is temporarily unavailable. Please try again.',
    );
  }

  return (await response.json()) as Product[];
}

export async function fetchProductById(
  id: number | string,
  signal?: AbortSignal,
): Promise<Product> {
  const response = await fetch(`/api/products/${encodeURIComponent(String(id))}`, {
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    const fallback =
      response.status === 404
        ? 'Awning not found.'
        : 'Unable to load awning details right now. Please try again.';
    throw await parseErrorResponse(response, fallback);
  }

  return (await response.json()) as Product;
}

export async function fetchOrderQuote(
  items: CartItem[],
  signal?: AbortSignal,
): Promise<OrderQuote> {
  const payloadItems: CartItem[] = items.map(({ product_id, quantity }) => ({
    product_id,
    quantity,
  }));

  const response = await fetch('/api/orders/quote', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ items: payloadItems }),
    signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(
      response,
      'Unable to calculate your live order quote right now. Please try again.',
    );
  }

  return (await response.json()) as OrderQuote;
}

const ORDER_SUBMIT_TIMEOUT_MS = 15_000;

export async function createOrder(
  payload: OrderCreatePayload,
): Promise<OrderConfirmation> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ORDER_SUBMIT_TIMEOUT_MS);

  const sanitizedPayload: OrderCreatePayload = {
    customer: {
      first_name: payload.customer.first_name,
      last_name: payload.customer.last_name,
      email: payload.customer.email,
      phone: payload.customer.phone,
    },
    shipping: {
      address: payload.shipping.address,
      apartment: payload.shipping.apartment,
      city: payload.shipping.city,
      state: payload.shipping.state,
      zip_code: payload.shipping.zip_code,
      country: payload.shipping.country,
    },
    items: payload.items.map(({ product_id, quantity }) => ({
      product_id,
      quantity,
    })),
    payment_method: payload.payment_method,
  };

  let response: Response;
  try {
    response = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(sanitizedPayload),
      signal: controller.signal,
    });
  } catch {
    const message = timedOut
      ? "We couldn't confirm whether your order was received due to a connection timeout. Your cart has been preserved — please check your order status or wait a moment before trying again."
      : "We couldn't confirm whether your order was received due to a connection interruption. Your cart has been preserved — please check your order status or wait a moment before trying again.";
    throw new ApiRequestError({
      status: 0,
      code: 'NETWORK_OR_TIMEOUT',
      message,
      isTimeout: true,
    });
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  if (response.status === 201) {
    return (await response.json()) as OrderConfirmation;
  }

  throw await parseApiRequestError(
    response,
    'We could not complete your order right now. Your cart has been preserved — please try again.',
  );
}
