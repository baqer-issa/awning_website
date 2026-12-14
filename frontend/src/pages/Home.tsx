import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProducts } from '../api';
import { ProductCard } from '../components/ProductCard';
import type { Product } from '../types';

function FeaturedProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchProducts({ signal: controller.signal })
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
  }, [reloadTick]);

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="loading">
        <p className="eyebrow">Loading collection</p>
        <div className="product-grid featured">
          {[1, 2, 3, 4].map((i) => (
            <div className="skeleton-card" key={i} aria-hidden="true">
              <div className="skeleton" />
              <div className="skeleton-line short" />
              <div className="skeleton-line" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="notice">
        <p>{error}</p>
        <button
          type="button"
          className="button outline"
          onClick={() => setReloadTick((tick) => tick + 1)}
        >
          Try again
        </button>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="empty">
        <h3>No awnings available right now.</h3>
        <p>Check back soon to explore the collection.</p>
      </div>
    );
  }

  return (
    <div className="product-grid featured">
      {products.slice(0, 4).map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

export function Home() {
  return (
    <>
      <section className="hero">
        <picture>
          <source media="(max-width: 600px)" srcSet="/assets/hero-mobile.png" />
          <img src="/assets/hero.png" alt="Natural retractable awning over a sunlit stone patio" />
        </picture>
        <div className="hero-shade" />
        <div className="container hero-content">
          <p className="eyebrow">The art of outdoor living</p>
          <h1>Make the outdoors yours.</h1>
          <p>
            Discover premium awnings that bring shade, comfort, and character to every outdoor space.
          </p>
          <div className="actions">
            <Link className="button light" to="/shop">
              Shop Awnings
            </Link>
            <Link className="story-link" to="/about">
              Explore Our Story →
            </Link>
          </div>
        </div>
      </section>

      <div className="benefits container">
        {[
          ['☼', 'Weather Resistant'],
          ['◇', 'Premium Materials'],
          ['✓', '5-Year Warranty'],
          ['⌁', 'Easy Installation'],
        ].map(([icon, text]) => (
          <div key={text}>
            <span aria-hidden="true">{icon}</span>
            {text}
          </div>
        ))}
      </div>

      <section className="container section">
        <p className="eyebrow">Shade for every space</p>
        <h2>A little more room to live.</h2>
        <div className="categories">
          {['Residential', 'Commercial', 'Motorized'].map((name) => (
            <Link to={'/shop?category=' + name} key={name}>
              <img src={'/assets/' + name.toLowerCase() + '.png'} alt={name + ' awning'} />
              <span>
                {name} Awnings <b aria-hidden="true">→</b>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">The collection</p>
            <h2>Our best sellers</h2>
          </div>
          <Link to="/shop">View all products →</Link>
        </div>
        <FeaturedProducts />
      </section>

      <section className="container story">
        <img src="/assets/craft.png" alt="Craftsperson inspecting awning fabric and hardware" />
        <div>
          <p className="eyebrow">Made to last</p>
          <h2>
            Built to weather
            <br />
            the years.
          </h2>
          <p>
            Thoughtfully engineered and made with premium materials, our awnings bring lasting
            comfort to the places you love most.
          </p>
          <Link className="button" to="/about">
            Learn More
          </Link>
        </div>
      </section>

      <section className="container section testimonials">
        <p className="eyebrow">Words from our customers</p>
        <h2>Made for moments outside.</h2>
        <div>
          {[
            [
              'Our patio finally feels like another room. The quality is exceptional.',
              'Mara · Portland, OR',
            ],
            [
              'Beautifully made, easy to install, and a pleasure to use every day.',
              'David · Austin, TX',
            ],
            [
              'Exactly the thoughtful detail our storefront needed.',
              'Nina · Charleston, SC',
            ],
          ].map(([quote, name]) => (
            <blockquote key={name}>
              <span aria-label="5 out of 5 stars">★★★★★</span>
              <p>“{quote}”</p>
              <cite>{name}</cite>
            </blockquote>
          ))}
        </div>
        <small>Illustrative testimonials from the fictional design prototype.</small>
      </section>

      <section className="cta">
        <img src="/assets/garden.png" alt="Shaded outdoor seating at sunset" />
        <div>
          <h2>Find your perfect shade.</h2>
          <p>Make more of every moment outdoors.</p>
          <Link className="button light" to="/shop">
            Shop Collection
          </Link>
        </div>
      </section>
    </>
  );
}
