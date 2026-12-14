import { Link } from 'react-router-dom';

const PILLARS = [
  {
    title: 'Standardized Engineering',
    description:
      'Precision-sized residential, commercial, and motorized frames engineered for dependable fit, smooth operation, and straightforward installation.',
  },
  {
    title: 'Direct-to-Customer Value',
    description:
      'Transparent pricing without showroom markups, paired with complimentary standard shipping on orders of $1,000 or more.',
  },
  {
    title: 'Weather-Ready Materials',
    description:
      'Solution-dyed acrylic fabrics, UV-resistant finishes, and powder-coated aluminum hardware selected for multi-season outdoor durability.',
  },
  {
    title: '5-Year Limited Warranty',
    description:
      'Every ShadeCraft awning is backed by five years of coverage on structural frames, mechanisms, and outdoor fabric integrity.',
  },
];

const LEADERSHIP = [
  {
    name: 'James Sullivan',
    role: 'Founder and CEO',
    image: '/assets/james.png',
    alt: 'Portrait of James Sullivan, Founder and CEO',
    bio: 'A lifelong maker inspired by the spaces that bring people together. James guides ShadeCraft’s vision for accessible architectural shade.',
  },
  {
    name: 'Olivia Bennett',
    role: 'Director of Product Design',
    image: '/assets/olivia.png',
    alt: 'Portrait of Olivia Bennett, Director of Product Design',
    bio: 'Olivia brings a material-led approach to timeless outdoor design, overseeing fabric durability, hardware finishes, and standardized sizing.',
  },
  {
    name: 'Daniel Brooks',
    role: 'Director of Operations',
    image: '/assets/daniel.png',
    alt: 'Portrait of Daniel Brooks, Director of Operations',
    bio: 'Daniel leads a thoughtful, dependable customer experience—coordinating fulfillment, quality inspection, and direct homeowner support.',
  },
];

export function About() {
  return (
    <div className="about-page">
      <section className="about-hero">
        <img
          src="/assets/about.png"
          alt="Architectural outdoor patio shaded by a tailored ShadeCraft awning"
        />
        <div className="about-hero-shade" aria-hidden="true" />
        <div className="container about-hero-content">
          <nav className="breadcrumb breadcrumb-light" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">About Us</span>
          </nav>
          <p className="eyebrow">Our story</p>
          <h1>Better living begins outdoors.</h1>
          <p className="about-hero-subtitle">Thoughtful shade for a life well lived.</p>
        </div>
      </section>

      <section className="container section about-intro">
        <div className="about-intro-grid">
          <div>
            <p className="eyebrow">Our purpose</p>
            <h2>Shade, made with intention.</h2>
          </div>
          <p className="about-lead">
            Founded on the belief that the best spaces extend beyond four walls, ShadeCraft began
            with one simple ambition: to make exceptional outdoor comfort more accessible. Whether
            framing a quiet backyard patio or welcoming guests to a neighborhood storefront, every
            awning is designed to feel calm, architectural, and enduring.
          </p>
        </div>
      </section>

      <section className="container about-mission-wrap" aria-labelledby="about-mission-heading">
        <div className="about-mission">
          <p id="about-mission-heading" className="eyebrow">
            Our mission
          </p>
          <blockquote>
            “To transform outdoor spaces through thoughtfully engineered shading solutions that
            combine lasting quality, everyday comfort, and timeless design.”
          </blockquote>
        </div>
      </section>

      <section className="container section">
        <div className="about-strategy">
          <img
            src="/assets/craft.png"
            alt="Craftsperson inspecting ShadeCraft awning fabric weave and metal hardware"
          />
          <div className="about-strategy-body">
            <p className="eyebrow">Our strategy</p>
            <h2>Built with care, for years to come.</h2>
            <p>
              We design standardized premium awnings, sell directly to our customers, and pair
              efficient fulfillment with genuinely helpful support. Every detail is considered, from
              the fabric to the frame.
            </p>
            <p>
              We choose durable fabrics and dependable hardware, source responsibly where possible,
              and design for longevity. The result is less replacement, more enjoyment, and shade
              that earns its place at home.
            </p>
            <div className="about-strategy-actions">
              <Link className="button" to="/shop">
                Explore the Collection
              </Link>
              <Link className="button outline" to="/contact">
                Contact Customer Care
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="container section about-pillars-section" aria-labelledby="pillars-heading">
        <p className="eyebrow">Craftsmanship &amp; quality</p>
        <h2 id="pillars-heading">What stands behind every ShadeCraft awning.</h2>
        <div className="about-pillars-grid">
          {PILLARS.map((pillar, index) => (
            <article className="about-pillar-card" key={pillar.title}>
              <span className="about-pillar-index" aria-hidden="true">
                0{index + 1}
              </span>
              <h3>{pillar.title}</h3>
              <p>{pillar.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="container section about-team-section" aria-labelledby="leadership-heading">
        <p className="eyebrow">The people behind ShadeCraft</p>
        <h2 id="leadership-heading">Meet our leadership.</h2>
        <div className="leadership-grid">
          {LEADERSHIP.map((leader) => (
            <article className="leader-card" key={leader.name}>
              <div className="leader-photo">
                <img src={leader.image} alt={leader.alt} />
              </div>
              <h3>{leader.name}</h3>
              <p className="leader-role">{leader.role}</p>
              <p className="leader-bio">{leader.bio}</p>
            </article>
          ))}
        </div>
        <p className="about-fictional-note">
          Note: ShadeCraft Awnings and all leadership profiles shown above are fictional and created
          for this academic storefront project.
        </p>
      </section>

      <section className="container section about-cta-section">
        <div className="about-cta-banner">
          <div>
            <p className="eyebrow">Ready to shade your space?</p>
            <h2>Find an awning built for your patio or storefront.</h2>
            <p>
              Browse our standardized residential, commercial, and motorized awnings—with
              complimentary shipping on orders of $1,000 or more.
            </p>
          </div>
          <div className="about-cta-actions">
            <Link className="button light" to="/shop">
              Shop Awnings
            </Link>
            <Link className="about-cta-link" to="/contact">
              Ask a Question →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
