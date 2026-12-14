import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

type ContactFormState = {
  name: string;
  email: string;
  topic: string;
  orderNumber: string;
  message: string;
};

type ContactFormErrors = Partial<Record<keyof ContactFormState, string>>;

type SubmittedSummary = {
  name: string;
  topic: string;
};

const TOPICS = [
  'Product sizing & selection',
  'Order & shipping question',
  'Returns & exchanges',
  '5-Year Warranty inquiry',
  'Commercial & bulk orders',
  'General inquiry',
];

const INITIAL_FORM: ContactFormState = {
  name: '',
  email: '',
  topic: TOPICS[0],
  orderNumber: '',
  message: '',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateContactForm(values: ContactFormState): ContactFormErrors {
  const errors: ContactFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Please enter your full name.';
  }

  const trimmedEmail = values.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Please enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address (for example, name@example.com).';
  }

  if (!values.topic.trim() || !TOPICS.includes(values.topic)) {
    errors.topic = 'Please select a topic.';
  }

  const trimmedMessage = values.message.trim();
  if (!trimmedMessage) {
    errors.message = 'Please enter a message describing how we can help.';
  } else if (trimmedMessage.length < 10) {
    errors.message = 'Please include at least 10 characters so we understand your question.';
  }

  return errors;
}

export function Contact() {
  const [form, setForm] = useState<ContactFormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [submitted, setSubmitted] = useState<SubmittedSummary | null>(null);

  function updateField<K extends keyof ContactFormState>(field: K, value: ContactFormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationErrors = validateContactForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmitted(null);
      return;
    }

    setErrors({});
    setSubmitted({
      name: form.name.trim(),
      topic: form.topic,
    });
    setForm(INITIAL_FORM);
  }

  return (
    <div className="container section contact-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Contact Us</span>
      </nav>

      <header className="contact-header">
        <p className="eyebrow">Customer care</p>
        <h1>How can we help?</h1>
        <p className="contact-subtitle">
          Questions about finding your shade? Our team is here to help with sizing, orders, returns,
          and your 5-year warranty.
        </p>
      </header>

      <div className="contact-layout">
        <section className="contact-form-card" aria-labelledby="contact-form-heading">
          <h2 id="contact-form-heading">Send us a message</h2>

          <div className="contact-sim-notice" role="note">
            <strong>Simulated Contact Form:</strong> This is an academic demonstration storefront.
            Submitting this form validates your input in your browser only—
            <strong>no message or email is actually sent</strong>, and your details are not stored.
          </div>

          {submitted && (
            <div className="contact-success-banner" role="status" aria-live="polite">
              <h3>Simulated inquiry recorded in preview — no message was sent</h3>
              <p>
                Thank you, {submitted.name}. Your simulated inquiry about{' '}
                <strong>{submitted.topic}</strong> passed validation. Because this is a simulated
                academic storefront, <strong>no message or email was actually sent</strong> and no
                personal data was saved.
              </p>
              <div className="contact-success-actions">
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setSubmitted(null)}
                >
                  Dismiss notice
                </button>
                <Link className="button" to="/shop">
                  Continue Shopping
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-grid-two">
              <div className="form-field">
                <label htmlFor="contact-name">
                  Full name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="contact-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="Alex Morgan"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'contact-name-error' : undefined}
                />
                {errors.name && (
                  <span id="contact-name-error" className="field-error" role="alert">
                    {errors.name}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="contact-email">
                  Email address <span aria-hidden="true">*</span>
                </label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="alex.morgan@example.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'contact-email-error' : undefined}
                />
                {errors.email && (
                  <span id="contact-email-error" className="field-error" role="alert">
                    {errors.email}
                  </span>
                )}
              </div>
            </div>

            <div className="form-grid-two">
              <div className="form-field">
                <label htmlFor="contact-topic">
                  Topic <span aria-hidden="true">*</span>
                </label>
                <select
                  id="contact-topic"
                  name="topic"
                  required
                  value={form.topic}
                  onChange={(e) => updateField('topic', e.target.value)}
                  aria-invalid={Boolean(errors.topic)}
                  aria-describedby={errors.topic ? 'contact-topic-error' : undefined}
                >
                  {TOPICS.map((topic) => (
                    <option key={topic} value={topic}>
                      {topic}
                    </option>
                  ))}
                </select>
                {errors.topic && (
                  <span id="contact-topic-error" className="field-error" role="alert">
                    {errors.topic}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="contact-order">Order number (optional)</label>
                <input
                  id="contact-order"
                  name="orderNumber"
                  type="text"
                  value={form.orderNumber}
                  onChange={(e) => updateField('orderNumber', e.target.value)}
                  placeholder="SC-XXXXXXXX"
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="contact-message">
                Message <span aria-hidden="true">*</span>
              </label>
              <textarea
                id="contact-message"
                name="message"
                rows={5}
                required
                value={form.message}
                onChange={(e) => updateField('message', e.target.value)}
                placeholder="Tell us about your patio dimensions, product question, or order..."
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? 'contact-message-error' : 'contact-message-hint'}
              />
              {errors.message ? (
                <span id="contact-message-error" className="field-error" role="alert">
                  {errors.message}
                </span>
              ) : (
                <span id="contact-message-hint" className="field-hint">
                  Simulated form only — no email or message will be transmitted.
                </span>
              )}
            </div>

            <div className="contact-form-actions">
              <button type="submit" className="button">
                Submit Simulated Inquiry
              </button>
            </div>
          </form>
        </section>

        <aside className="contact-details-card" aria-labelledby="contact-details-heading">
          <p className="eyebrow">Customer service</p>
          <h2 id="contact-details-heading">Support details</h2>
          <p className="contact-details-intro">
            Our team can help with awning sizing, orders, returns, and your 5-year warranty.
          </p>

          <dl className="contact-details-list">
            <div>
              <dt>Email</dt>
              <dd>support@shadecraft.example</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>(800) 555-0142</dd>
            </div>
            <div>
              <dt>Business hours</dt>
              <dd>Mon–Fri, 9am–5pm ET</dd>
            </div>
            <div>
              <dt>Studio headquarters (fictional)</dt>
              <dd>
                ShadeCraft Awnings
                <br />
                420 Canopy Way, Suite 200
                <br />
                Columbus, OH 43210
              </dd>
            </div>
          </dl>

          <div className="contact-quick-links">
            <p className="eyebrow">Shipping, returns &amp; warranty</p>
            <ul>
              <li>
                <a href="#shipping">Shipping rates &amp; return policy ↓</a>
              </li>
              <li>
                <a href="#warranty">5-Year Limited Warranty coverage ↓</a>
              </li>
            </ul>
          </div>

          <p className="contact-details-note">
            Contact details above are fictional placeholders for this academic project.
          </p>
        </aside>
      </div>

      <div className="contact-policies">
        <section id="shipping" className="policy-card" aria-labelledby="shipping-heading">
          <p className="eyebrow">Shipping &amp; returns</p>
          <h2 id="shipping-heading">Transparent delivery, built for outdoor orders.</h2>
          <div className="policy-grid">
            <div>
              <h3>Complimentary shipping at $1,000+</h3>
              <p>
                Orders with a merchandise subtotal of <strong>$1,000.00 or more</strong> qualify for
                complimentary standard shipping automatically at checkout.
              </p>
            </div>
            <div>
              <h3>Flat-rate standard shipping</h3>
              <p>
                Orders with a merchandise subtotal under $1,000.00 ship for a flat rate of{' '}
                <strong>$49.99</strong>, calculated alongside estimated 7.5% merchandise tax before
                you place your order.
              </p>
            </div>
            <div>
              <h3>Delivery timeline &amp; returns</h3>
              <p>
                Standardized awnings typically ship within 2 business days and arrive in 5–8
                business days. Uninstalled awnings in original packaging may be returned within 30
                days of delivery.
              </p>
            </div>
          </div>
        </section>

        <section id="warranty" className="policy-card" aria-labelledby="warranty-heading">
          <p className="eyebrow">5-year warranty</p>
          <h2 id="warranty-heading">Backed for five seasons and beyond.</h2>
          <div className="policy-grid">
            <div>
              <h3>What the warranty covers</h3>
              <p>
                Every ShadeCraft awning includes a 5-year limited warranty covering powder-coated
                aluminum frames, retraction arms, motorized drives, and solution-dyed acrylic fabric
                against manufacturing defects and premature UV fading.
              </p>
            </div>
            <div>
              <h3>Care &amp; exclusions</h3>
              <p>
                Coverage applies to normal residential and light commercial use when installed
                according to supplied mounting instructions. Damage from severe windstorms, heavy
                snow load, or unauthorized modifications is excluded.
              </p>
            </div>
            <div>
              <h3>How warranty support works</h3>
              <p>
                Keep your server-issued order confirmation number for reference. In this academic
                storefront demonstration, warranty policies are illustrative and no live claims are
                processed.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
