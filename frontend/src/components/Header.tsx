import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';

type HeaderProps = {
  cartCount?: number;
};

export function Header({ cartCount }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { totalCount } = useCart();
  const displayCount = cartCount ?? totalCount;

  useEffect(() => {
    setOpen(false);
  }, [location]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="announcement">Complimentary shipping on orders of $1,000 or more</div>
      <header className="header">
        <div className="container nav">
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen(!open)}
            aria-label={open ? 'Close menu' : 'Open menu'}
          >
            {open ? '×' : '☰'}
          </button>
          <Link to="/" className="logo">
            <span aria-hidden="true">⌂</span>
            <span>
              SHADECRAFT
              <small>AWNINGS</small>
            </span>
          </Link>
          <nav
            id="main-nav"
            className={open ? 'nav-links open' : 'nav-links'}
            aria-label="Main navigation"
          >
            {[
              ['/', 'Home'],
              ['/shop', 'Shop'],
              ['/about', 'About Us'],
              ['/contact', 'Contact Us'],
            ].map(([to, label]) => (
              <NavLink end={to === '/'} to={to} key={to}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="nav-end">
            <Link className="search-link" to="/shop" aria-label="Search products">
              ⌕
            </Link>
            <Link
              to="/cart"
              className={displayCount > 0 ? 'bag-link has-items' : 'bag-link'}
              aria-label={`Shopping bag with ${displayCount} ${displayCount === 1 ? 'item' : 'items'}`}
            >
              Bag ({displayCount})
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}
