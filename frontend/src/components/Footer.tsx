import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer>
      <div className="container footer-grid">
        <div>
          <Link className="footer-logo" to="/">
            SHADECRAFT
          </Link>
          <p>
            Designed for comfort.
            <br />
            Built for the outdoors.
          </p>
        </div>
        <div>
          <h3>SHOP</h3>
          {['All awnings', 'Residential', 'Commercial', 'Motorized'].map((x) => (
            <Link key={x} to={'/shop' + (x === 'All awnings' ? '' : '?category=' + x)}>
              {x}
            </Link>
          ))}
        </div>
        <div>
          <h3>COMPANY</h3>
          <Link to="/about">About us</Link>
          <Link to="/contact">Contact us</Link>
          <Link to="/contact#shipping">Shipping &amp; returns</Link>
          <Link to="/contact#warranty">Warranty</Link>
        </div>
        <div>
          <h3>GET IN TOUCH</h3>
          <Link to="/contact">support@shadecraft.example</Link>
          <p>
            (800) 555-0142
            <br />
            Mon–Fri, 9am–5pm ET
          </p>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© 2026 ShadeCraft Awnings</span>
        <span>Fictional academic storefront · Simulated checkout</span>
      </div>
    </footer>
  );
}
