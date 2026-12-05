import { useState, useRef, useCallback, useEffect } from 'react';
import { ArrowRight, AlertCircle, Loader2, Sparkles } from 'lucide-react';
import './RegistrationPage.css';

const INDIAN_MOBILE_REGEX = /^(?:\+91|91|0)?([6-9]\d{9})$/;

function validateForm({ fullName, phone }) {
  const errors = {};
  const trimmedName = fullName.trim();
  const trimmedPhone = phone.trim();

  if (!trimmedName) {
    errors.fullName = 'Please enter your full name.';
  } else if (trimmedName.length < 2 || trimmedName.length > 120) {
    errors.fullName = 'Full name must be between 2 and 120 characters.';
  }

  const normalizedPhone = trimmedPhone.replace(/[\s()-]/g, '');
  if (!trimmedPhone) {
    errors.phone = 'Please enter your phone number.';
  } else if (trimmedPhone.length > 25 || !INDIAN_MOBILE_REGEX.test(normalizedPhone)) {
    errors.phone =
      'Please enter a valid 10-digit Indian mobile number (optional +91, 91, or 0 prefix).';
  }

  return errors;
}

export default function RegistrationPage({ onSuccess }) {
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState(null);
  const isSubmittingRef = useRef(false);

  // Warm up the Google Apps Script container while the visitor types.
  useEffect(() => {
    const endpoint = (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();
    if (!endpoint) return;
    fetch(endpoint, { method: 'GET', mode: 'no-cors' }).catch(() => {});
  }, []);

  const handleChange = useCallback(
    (field) => (event) => {
      const value = event.target.value;

      setFormData((prev) =>
        prev[field] === value ? prev : { ...prev, [field]: value }
      );

      setErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
      setSubmitStatus((prev) => (prev ? null : prev));
    },
    []
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || isSubmittingRef.current) return;

    const validationErrors = validateForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const directEndpoint = (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitStatus(null);

    const payload = {
      fullName: formData.fullName.trim(),
      phone: formData.phone.trim(),
    };

    try {
      // Prefer same-origin /api/register on Vercel to avoid browser CORS/redirect blocks.
      let response = await fetch('/api/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      // Fallback to direct Apps Script URL only when /api/register is unavailable (e.g. plain Vite dev).
      if (response.status === 404) {
        if (!directEndpoint) {
          console.error('[registration] /api/register returned 404 and VITE_APPS_SCRIPT_URL is empty.');
          setSubmitStatus({
            type: 'error',
            message:
              'Registration endpoint is not configured. Set VITE_APPS_SCRIPT_URL in your .env file.',
          });
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          return;
        }

        console.warn('[registration] /api/register unavailable (404); falling back to direct endpoint.');
        response = await fetch(directEndpoint, {
          method: 'POST',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: JSON.stringify(payload),
        });
      }

      if (response.type === 'opaque') {
        console.error('[registration] Received opaque response; cannot verify server result.');
        setSubmitStatus({
          type: 'error',
          message:
            'Unable to verify registration with the server. Please try again.',
        });
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      let result;
      try {
        result = await response.json();
      } catch (parseErr) {
        console.error('[registration] Non-JSON response received:', {
          status: response.status,
          type: response.type,
          error: parseErr?.name || 'SyntaxError',
        });
        setSubmitStatus({
          type: 'error',
          message:
            'Received an unexpected response from the registration server. Please try again.',
        });
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      if (!response.ok || !result || result.ok !== true) {
        console.error('[registration] Server rejected or failed request:', {
          status: response.status,
          ok: Boolean(result && result.ok),
        });
        setSubmitStatus({
          type: 'error',
          message:
            (result && result.error) ||
            'Registration could not be saved. Please check your details and try again.',
        });
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      onSuccess({
        visitorName: payload.fullName,
        registrationId: String(result.registrationId || '').trim(),
      });
    } catch (err) {
      console.error('[registration] Network/fetch error:', {
        name: err?.name || 'Error',
        message: err?.message || 'Unknown fetch error',
      });
      setSubmitStatus({
        type: 'error',
        message:
          'Unable to submit registration right now. Please check your connection and try again.',
      });
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="nlx-shell">
      <header className="nlx-header">
        <div className="nlx-brand" aria-label="Neurolinx AI">
          <span className="nlx-brand-mark" aria-hidden="true">
            <Sparkles size={18} strokeWidth={2} />
          </span>
          <span className="nlx-brand-text">NEUROLINX AI</span>
        </div>
      </header>

      <main className="nlx-reg-main">
        <section className="nlx-reg-card" aria-labelledby="reg-heading">
          <div className="nlx-reg-intro">
            <h1 id="reg-heading" className="nlx-reg-heading">
              Welcome to Neurolinx AI
            </h1>
            <p className="nlx-reg-subtitle">
              Register to experience the future of AI.
            </p>
          </div>

          <form className="nlx-reg-form" onSubmit={handleSubmit} noValidate>
            <div className="nlx-field">
              <label className="nlx-label" htmlFor="reg-name">
                Full Name
              </label>
              <input
                id="reg-name"
                name="name"
                type="text"
                autoComplete="name"
                className={`nlx-text-input${errors.fullName ? ' has-error' : ''}`}
                placeholder="Enter your full name"
                value={formData.fullName}
                onChange={handleChange('fullName')}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? 'reg-name-error' : undefined}
                required
              />
              {errors.fullName && (
                <p id="reg-name-error" className="nlx-field-error">
                  {errors.fullName}
                </p>
              )}
            </div>

            <div className="nlx-field">
              <label className="nlx-label" htmlFor="reg-phone">
                Phone Number
              </label>
              <input
                id="reg-phone"
                name="tel"
                type="tel"
                autoComplete="tel"
                className={`nlx-text-input${errors.phone ? ' has-error' : ''}`}
                placeholder="Enter your phone number"
                value={formData.phone}
                onChange={handleChange('phone')}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'reg-phone-error' : undefined}
                required
              />
              {errors.phone && (
                <p id="reg-phone-error" className="nlx-field-error">
                  {errors.phone}
                </p>
              )}
            </div>

            {submitStatus && (
              <div
                className={`nlx-alert nlx-alert-${submitStatus.type}`}
                role="status"
                aria-live="polite"
              >
                <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
                <span>{submitStatus.message}</span>
              </div>
            )}

            <button
              type="submit"
              className="nlx-submit-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2
                    size={18}
                    strokeWidth={2.2}
                    className="nlx-spin"
                    aria-hidden="true"
                  />
                  <span>Preparing your AI experience...</span>
                </>
              ) : (
                <>
                  <span>COME EXPERIENCE</span>
                  <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
