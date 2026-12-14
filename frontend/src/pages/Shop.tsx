import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchProducts } from '../api';
import { ProductCard } from '../components/ProductCard';
import {
  matchesShopCategory,
  SHOP_CATEGORIES,
  type Product,
  type ShopCategory,
} from '../types';

function normalizeCategory(raw: string | null): ShopCategory {
  if (!raw) return 'All';
  const match = SHOP_CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.trim().toLowerCase(),
  );
  return match ?? 'All';
}

export function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = normalizeCategory(searchParams.get('category'));
  const urlQuery = searchParams.get('name') ?? '';

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery.trim());
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Sync local input when URL query param changes externally (e.g., back/forward nav)
  useEffect(() => {
    setSearchInput(urlQuery);
    setDebouncedQuery(urlQuery.trim());
  }, [urlQuery]);

  // Debounce live typing to query GET /api/products?name=...
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedQuery) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (trimmed) {
            next.set('name', trimmed);
          } else {
            next.delete('name');
          }
          return next;
        },
        { replace: true },
      );
    }, 250);

    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedQuery, setSearchParams]);

  // Fetch products from live API whenever search query or retry changes
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchProducts({ name: debouncedQuery, signal: controller.signal })
      .then((data) => {
        setProducts(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Our collection is temporarily unavailable. Please try again.';
        setError(message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, reloadTick]);

  const filteredProducts = useMemo(
    () => products.filter((product) => matchesShopCategory(product, activeCategory)),
    [products, activeCategory],
  );

  const hasActiveFilters = activeCategory !== 'All' || debouncedQuery.length > 0;

  function handleCategoryChange(category: ShopCategory) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (category === 'All') {
        next.delete('category');
      } else {
        next.set('category', category);
      }
      return next;
    });
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setDebouncedQuery(trimmed);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (trimmed) {
        next.set('name', trimmed);
      } else {
        next.delete('name');
      }
      return next;
    });
  }

  function handleClearSearch() {
    setSearchInput('');
    setDebouncedQuery('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('name');
      return next;
    });
  }

  function handleClearAllFilters() {
    setSearchInput('');
    setDebouncedQuery('');
    setSearchParams({});
  }

  return (
    <section className="container section">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link to="/">Home</Link> / <span aria-current="page">Shop</span>
      </nav>

      <div className="shop-header">
        <p className="eyebrow">The collection</p>
        <h1>Explore our collection</h1>
        <p className="shop-subtitle">
          Thoughtfully designed shade for the spaces you love.
        </p>
      </div>

      <div className="shop-controls">
        <div className="category-pills" role="group" aria-label="Filter by category">
          {SHOP_CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                className={`pill${isActive ? ' active' : ''}`}
                aria-pressed={isActive}
                onClick={() => handleCategoryChange(category)}
              >
                {category}
              </button>
            );
          })}
        </div>

        <form className="search-form" role="search" onSubmit={handleSearchSubmit}>
          <label htmlFor="shop-search" className="sr-only">
            Search awnings by name
          </label>
          <div className="search-input-wrap">
            <input
              id="shop-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search awnings..."
              autoComplete="off"
            />
            {searchInput.length > 0 && (
              <button
                type="button"
                className="search-clear"
                onClick={handleClearSearch}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>
          <button type="submit" className="button search-submit">
            Search
          </button>
        </form>
      </div>

      {!loading && !error && (
        <p className="results-summary" aria-live="polite">
          Showing {filteredProducts.length}{' '}
          {filteredProducts.length === 1 ? 'awning' : 'awnings'}
          {activeCategory !== 'All' ? ` in ${activeCategory}` : ''}
          {debouncedQuery ? ` matching “${debouncedQuery}”` : ''}
        </p>
      )}

      {loading && (
        <div role="status" aria-live="polite" className="loading">
          <p className="eyebrow">Loading awnings</p>
          <div className="product-grid">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div className="skeleton-card" key={i} aria-hidden="true">
                <div className="skeleton" />
                <div className="skeleton-line short" />
                <div className="skeleton-line" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="notice">
          <h2>Unable to load collection</h2>
          <p>{error}</p>
          <button
            type="button"
            className="button outline"
            onClick={() => setReloadTick((tick) => tick + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && filteredProducts.length === 0 && (
        <div className="empty">
          <h2>No awnings match your search</h2>
          <p>
            {hasActiveFilters
              ? 'Try adjusting your search term or selecting a different category.'
              : 'Check back soon to explore the collection.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="button outline"
              onClick={handleClearAllFilters}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {!loading && !error && filteredProducts.length > 0 && (
        <div className="product-grid">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}
