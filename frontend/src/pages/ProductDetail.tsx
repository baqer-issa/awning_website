import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError, fetchProductById } from '../api';
import { useCart } from '../context/CartContext';
import { formatMoney, getStockInfo, type Product } from '../types';

export function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const { addItem, getItemQuantity } = useCart();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [cartNotice, setCartNotice] = useState<{ text: string; isWarning: boolean } | null>(null);

  useEffect(() => {
    setQuantity(1);
    setCartNotice(null);
  }, [id]);

  useEffect(() => {
    if (!id || !/^\d+$/.test(id)) {
      setProduct(null);
      setNotFound(true);
      setError('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError('');

    fetchProductById(id, controller.signal)
      .then((data) => {
        setProduct(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (err instanceof ApiClientError && err.status === 404) {
          setProduct(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load awning details right now. Please try again.';
        setProduct(null);
        setError(message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, reloadTick]);

  if (loading) {
    return (
      <section className="container section">
        <div role="status" aria-live="polite" className="loading">
          <p className="eyebrow">Loading awning details</p>
          <div className="product-detail-grid" aria-hidden="true">
            <div className="skeleton skeleton-detail-img" />
            <div className="product-detail-info">
              <div className="skeleton-line short" />
              <div className="skeleton-line tall" />
              <div className="skeleton-line short" />
              <div className="skeleton-line" />
              <div className="skeleton-line" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (notFound) {
    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <Link to="/shop">Shop</Link> /{' '}
          <span aria-current="page">Not found</span>
        </nav>
        <div className="empty">
          <h1>Awning not found</h1>
          <p>
            The awning you requested is not in our current catalog or the link may be outdated.
          </p>
          <Link className="button" to="/shop">
            Back to Shop
          </Link>
        </div>
      </section>
    );
  }

  if (error || !product) {
    return (
      <section className="container section">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/">Home</Link> / <Link to="/shop">Shop</Link>
        </nav>
        <div role="alert" className="notice">
          <h1>Unable to load awning</h1>
          <p>{error || 'Something went wrong while loading this product.'}</p>
          <div className="notice-actions">
            <button
              type="button"
              className="button"
              onClick={() => setReloadTick((tick) => tick + 1)}
            >
              Try again
            </button>
            <Link className="button outline" to="/shop">
              Back to Shop
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const stock = getStockInfo(product.available_quantity);
  const isOutOfStock = stock.level === 'out_of_stock';
  const inCartQty = getItemQuantity(product.id);
  const maxQty = Math.max(1, product.available_quantity);
  const clampedQty = Math.min(Math.max(1, quantity), maxQty);
  const specEntries = Object.entries(product.specifications ?? {});

  function handleDecrease() {
    setQuantity((prev) => Math.max(1, prev - 1));
    setCartNotice(null);
  }

  function handleIncrease() {
    setQuantity((prev) => Math.min(maxQty, prev + 1));
    setCartNotice(null);
  }

  function handleAddToCart() {
    if (isOutOfStock || !product) return;

    if (inCartQty >= product.available_quantity) {
      setCartNotice({
        text: `You already have all ${product.available_quantity} available in your bag.`,
        isWarning: true,
      });
      return;
    }

    const result = addItem(product.id, clampedQty, product.available_quantity);
    if (result.added === 0) {
      setCartNotice({
        text: `You already have the maximum available quantity (${product.available_quantity}) in your bag.`,
        isWarning: true,
      });
      return;
    }

    if (result.capped) {
      setCartNotice({
        text: `Added ${result.added} to bag (${result.quantityInCart} in bag — maximum available stock reached).`,
        isWarning: false,
      });
    } else {
      setCartNotice({
        text: `Added ${result.added} × ${product.name} to bag (${result.quantityInCart} in bag).`,
        isWarning: false,
      });
    }
  }

  return (
    <section className="container section">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link to="/">Home</Link> / <Link to="/shop">Shop</Link> /{' '}
        <span aria-current="page">{product.name}</span>
      </nav>

      <div className="product-detail-grid">
        <div className="product-detail-media">
          <img src={product.image_url} alt={product.name} />
          {stock.badgeLabel && (
            <span
              className={`stock-badge ${
                isOutOfStock ? 'stock-badge-out' : 'stock-badge-low'
              }`}
            >
              {stock.badgeLabel}
            </span>
          )}
        </div>

        <div className="product-detail-info">
          <p className="eyebrow">{product.category}</p>
          <h1>{product.name}</h1>

          <div className="detail-price-row">
            <p className="detail-price">{formatMoney(product.price)}</p>
            <span className={`detail-stock detail-stock-${stock.level}`}>
              {stock.level === 'out_of_stock'
                ? 'Currently unavailable'
                : stock.level === 'low_stock'
                  ? `Only ${product.available_quantity} left in stock`
                  : `In stock (${product.available_quantity} available)`}
            </span>
          </div>

          <p className="detail-description">{product.description}</p>

          <div className="purchase-controls">
            <div className="qty-group">
              <label htmlFor="detail-qty">Quantity</label>
              <div className="qty-control">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={isOutOfStock || clampedQty <= 1}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <input
                  id="detail-qty"
                  type="number"
                  min={1}
                  max={maxQty}
                  value={isOutOfStock ? 0 : clampedQty}
                  disabled={isOutOfStock}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      setQuantity(Math.min(Math.max(1, parsed), maxQty));
                      setCartNotice(null);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={isOutOfStock || clampedQty >= maxQty}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="button"
              className="button detail-add-btn"
              disabled={isOutOfStock}
              aria-disabled={isOutOfStock}
              onClick={handleAddToCart}
            >
              {isOutOfStock ? 'Currently unavailable' : 'Add to Cart'}
            </button>
          </div>

          {inCartQty > 0 && !cartNotice && (
            <p className="detail-in-bag">
              {inCartQty} currently in your bag · <Link to="/cart">View bag</Link>
            </p>
          )}

          {cartNotice && (
            <div
              role="status"
              aria-live="polite"
              className={`detail-feedback${cartNotice.isWarning ? ' detail-feedback-warning' : ''}`}
            >
              <span>{cartNotice.text}</span>{' '}
              <Link to="/cart" className="detail-feedback-link">
                View bag →
              </Link>
            </div>
          )}

          <p className="detail-note">
            Complimentary shipping on orders of $1,000 or more · 5-year warranty
          </p>

          {specEntries.length > 0 && (
            <div className="specs-section">
              <h2>Specifications</h2>
              <table className="specs-table">
                <tbody>
                  {specEntries.map(([key, value]) => (
                    <tr key={key}>
                      <th scope="row">{key}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Link to="/shop" className="back-link">
            ← Back to all awnings
          </Link>
        </div>
      </div>
    </section>
  );
}
