import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { formatMoney, getStockInfo, type Product } from '../types';

type ProductCardProps = {
  product: Product;
  onAddToCart?: (product: Product) => void;
};

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { addItem, getItemQuantity } = useCart();
  const [feedback, setFeedback] = useState('');

  const stock = getStockInfo(product.available_quantity);
  const isOutOfStock = stock.level === 'out_of_stock';
  const detailPath = `/products/${product.id}`;
  const inCartQty = getItemQuantity(product.id);
  const atMaxStock = !isOutOfStock && inCartQty >= product.available_quantity;

  function handleQuickAdd() {
    if (isOutOfStock) return;
    if (onAddToCart) {
      onAddToCart(product);
      return;
    }
    const result = addItem(product.id, 1, product.available_quantity);
    if (result.added > 0) {
      setFeedback(`Added to bag (${result.quantityInCart} in bag)`);
    } else {
      setFeedback(`Max stock (${product.available_quantity}) in bag`);
    }
  }

  return (
    <article
      className={`product${isOutOfStock ? ' product-out-of-stock' : ''}`}
      data-product-id={product.id}
    >
      <Link to={detailPath} className="product-media">
        <img src={product.image_url} alt={product.name} loading="lazy" />
        {stock.badgeLabel && (
          <span
            className={`stock-badge ${
              isOutOfStock ? 'stock-badge-out' : 'stock-badge-low'
            }`}
          >
            {stock.badgeLabel}
          </span>
        )}
      </Link>

      <p className="product-category">{product.category}</p>

      <h3>
        <Link to={detailPath}>{product.name}</Link>
      </h3>

      <div className="product-meta">
        <strong>{formatMoney(product.price)}</strong>
        <span className={`stock-text stock-text-${stock.level}`}>{stock.label}</span>
      </div>

      <div className="product-actions">
        <Link className="button outline" to={detailPath}>
          View Details
        </Link>
        {isOutOfStock ? (
          <button
            type="button"
            className="button disabled-action"
            disabled
            aria-disabled="true"
          >
            Currently unavailable
          </button>
        ) : (
          <button
            type="button"
            className="button"
            onClick={handleQuickAdd}
            disabled={atMaxStock && !onAddToCart}
            aria-disabled={atMaxStock && !onAddToCart}
          >
            {atMaxStock && !onAddToCart ? 'Max in Bag' : 'Add to Cart'}
          </button>
        )}
      </div>

      {feedback && (
        <p role="status" aria-live="polite" className="card-feedback">
          {feedback} · <Link to="/cart">View bag</Link>
        </p>
      )}
    </article>
  );
}
