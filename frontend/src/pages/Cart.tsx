import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProducts } from '../api';
import { useCart } from '../context/CartContext';
import {
  calculateEstimatedTaxCents,
  formatCents,
  formatMoney,
  FREE_SHIPPING_THRESHOLD_CENTS,
  getStockInfo,
  parsePriceToCents,
  STANDARD_SHIPPING_CENTS,
  type Product,
} from '../types';

export function Cart() {
  const {
    items,
    totalCount,
    adjustmentNotices,
    clearAdjustmentNotices,
    setQuantity,
    removeItem,
    reconcileWithCatalog,
  } = useCart();

  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(() => items.length > 0);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Fetch live catalog on mount / retry to hydrate cart lines and reconcile stale stock
  useEffect(() => {
    if (items.length === 0 && reloadTick === 0 && catalog.length === 0) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchProducts({ signal: controller.signal })
      .then((products) => {
        setCatalog(products);
        reconcileWithCatalog(products);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to verify current catalog prices and availability. Please try again.';
        setError(message);
        setLoading(false);
      });

    return () => controller.abort();
    // Intentionally triggered on mount and explicit retry (reloadTick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadTick, reconcileWithCatalog]);

  const productMap = useMemo(() => {
    const map = new Map<number, Product>();
    for (const product of catalog) {
      map.set(product.id, product);
    }
    return map;
  }, [catalog]);

  const hydratedLines = useMemo(() => {
    return items.map((item) => {
      const product = productMap.get(item.product_id) ?? null;
      const unitCents = product ? parsePriceToCents(product.price) : 0;
      const lineCents = unitCents * item.quantity;
      const hasStockIssue =
        !product ||
        product.available_quantity <= 0 ||
        item.quantity > product.available_quantity;

      return {
        item,
        product,
        unitCents,
        lineCents,
        hasStockIssue,
      };
    });
  }, [items, productMap]);

  const subtotalCents = useMemo(
    () => hydratedLines.reduce((sum, line) => sum + line.lineCents, 0),
    [hydratedLines],
  );

  const hasUnresolvedStockIssues = useMemo(
    () => hydratedLines.some((line) => line.hasStockIssue),
    [hydratedLines],
  );

  const qualifiesForFreeShipping = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;
  const shippingCents =
    subtotalCents === 0 || qualifiesForFreeShipping ? 0 : STANDARD_SHIPPING_CENTS;
  const remainingForFreeShippingCents = Math.max(
    0,
    FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents,
  );
  const estimatedTaxCents = calculateEstimatedTaxCents(subtotalCents);
  const estimatedTotalCents = subtotalCents + shippingCents + estimatedTaxCents;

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

  if (loading) {
    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <span aria-current="page">Cart</span>
        </nav>
        <div role="status" aria-live="polite" className="loading">
          <p className="eyebrow">Verifying your cart</p>
          <h1>Your cart</h1>
          <div className="cart-layout" aria-hidden="true">
            <div className="cart-items-col">
              <div className="skeleton-card">
                <div className="skeleton-line tall" />
                <div className="skeleton-line" />
                <div className="skeleton-line short" />
              </div>
            </div>
            <div className="cart-summary">
              <div className="skeleton-line short" />
              <div className="skeleton-line" />
              <div className="skeleton-line tall" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (error && items.length > 0) {
    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <span aria-current="page">Cart</span>
        </nav>
        <div role="alert" className="notice">
          <h1>Unable to load your cart</h1>
          <p>{error}</p>
          <div className="notice-actions">
            <button
              type="button"
              className="button"
              onClick={() => setReloadTick((tick) => tick + 1)}
            >
              Try again
            </button>
            <Link className="button outline" to="/shop">
              Continue shopping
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
          <Link to="/">Home</Link> / <span aria-current="page">Cart</span>
        </nav>
        {adjustmentBanner}
        <div className="empty cart-empty">
          <p className="eyebrow">Shopping bag</p>
          <h1>Your cart is empty.</h1>
          <p>
            Explore our collection of architectural awnings to find lasting shade for your
            outdoor space.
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
        <Link to="/">Home</Link> / <span aria-current="page">Cart</span>
      </nav>

      <div className="cart-header">
        <div>
          <p className="eyebrow">Shopping bag</p>
          <h1>Your cart</h1>
        </div>
        <p className="cart-count-summary">
          {totalCount} {totalCount === 1 ? 'item' : 'items'}
        </p>
      </div>

      {adjustmentBanner}

      <div className="cart-layout">
        <div className="cart-items-col">
          <div className="cart-table-head" aria-hidden="true">
            <span>Product</span>
            <span>Quantity</span>
            <span className="cart-col-total">Total</span>
          </div>

          <ul className="cart-list">
            {hydratedLines.map(({ item, product, lineCents }) => {
              if (!product) {
                return (
                  <li key={item.product_id} className="cart-row">
                    <div className="cart-row-product">
                      <div className="cart-item-info">
                        <p className="cart-item-name">Product #{item.product_id}</p>
                        <p className="stock-text stock-text-out_of_stock">
                          Unable to verify availability
                        </p>
                        <button
                          type="button"
                          className="cart-remove-btn"
                          onClick={() => removeItem(item.product_id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              }

              const stock = getStockInfo(product.available_quantity);
              const detailPath = `/products/${product.id}`;
              const specWidth = product.specifications?.Width ?? product.specifications?.width;
              const atMaxStock = item.quantity >= product.available_quantity;

              return (
                <li
                  key={product.id}
                  className="cart-row"
                  data-product-id={product.id}
                >
                  <div className="cart-row-product">
                    <Link to={detailPath} className="cart-thumb">
                      <img src={product.image_url} alt={product.name} />
                    </Link>

                    <div className="cart-item-info">
                      <p className="cart-item-category">
                        {product.category}
                        {specWidth ? ` · ${specWidth}` : ''}
                      </p>
                      <h2 className="cart-item-name">
                        <Link to={detailPath}>{product.name}</Link>
                      </h2>
                      <p className="cart-item-unit-price">
                        {formatMoney(product.price)} each
                      </p>
                      <p className={`cart-item-stock stock-text-${stock.level}`}>
                        {stock.label}
                      </p>
                      <button
                        type="button"
                        className="cart-remove-btn"
                        onClick={() => removeItem(product.id)}
                        aria-label={`Remove ${product.name} from cart`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="cart-row-qty">
                    <div className="qty-control cart-qty-control">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity(
                            product.id,
                            item.quantity - 1,
                            product.available_quantity,
                          )
                        }
                        disabled={item.quantity <= 1}
                        aria-label={`Decrease quantity of ${product.name}`}
                      >
                        −
                      </button>
                      <span
                        className="cart-qty-value"
                        aria-label={`Quantity for ${product.name}`}
                      >
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity(
                            product.id,
                            item.quantity + 1,
                            product.available_quantity,
                          )
                        }
                        disabled={atMaxStock}
                        aria-label={`Increase quantity of ${product.name}`}
                      >
                        +
                      </button>
                    </div>
                    {atMaxStock && (
                      <span className="cart-qty-cap">
                        Max available ({product.available_quantity})
                      </span>
                    )}
                  </div>

                  <div className="cart-row-total">
                    <strong>{formatCents(lineCents)}</strong>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="cart-footer-nav">
            <Link to="/shop" className="back-link">
              ← Continue shopping
            </Link>
          </div>
        </div>

        <aside className="cart-summary" aria-label="Order summary">
          <h2>Order summary</h2>

          <dl className="summary-lines">
            <div className="summary-line">
              <dt>Subtotal</dt>
              <dd>{formatCents(subtotalCents)}</dd>
            </div>
            <div className="summary-line">
              <dt>Estimated shipping</dt>
              <dd>{qualifiesForFreeShipping ? 'Complimentary' : formatCents(shippingCents)}</dd>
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

          <p className="summary-shipping-note">
            {qualifiesForFreeShipping
              ? 'Complimentary shipping on orders of $1,000 or more is applied.'
              : `Complimentary shipping on orders of $1,000 or more (add ${formatCents(remainingForFreeShippingCents)} more), or $49.99 below $1,000.`}
          </p>

          {items.length === 0 || hasUnresolvedStockIssues ? (
            <button
              type="button"
              className="button cart-checkout-btn"
              disabled
              aria-disabled="true"
            >
              Proceed to Checkout
            </button>
          ) : (
            <Link to="/checkout" className="button cart-checkout-btn">
              Proceed to Checkout
            </Link>
          )}

          <p className="summary-secure-note">
            Secure, simulated checkout · Final totals confirmed at checkout
          </p>
        </aside>
      </div>
    </section>
  );
}
