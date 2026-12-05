const MAX_NAME_LENGTH = 120;
const MAX_PHONE_LENGTH = 25;

function parseBody(rawBody) {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody);
    } catch {
      return null;
    }
  }
  if (typeof rawBody === 'object') {
    return rawBody;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      error: 'Method not allowed.',
    });
  }

  const endpoint = String(
    process.env.APPS_SCRIPT_URL || process.env.VITE_APPS_SCRIPT_URL || ''
  ).trim();

  if (!endpoint) {
    console.error('[register] Missing APPS_SCRIPT_URL / VITE_APPS_SCRIPT_URL.');
    return res.status(500).json({
      ok: false,
      error: 'Registration service is not configured yet.',
    });
  }

  const body = parseBody(req.body);
  if (!body) {
    return res.status(400).json({
      ok: false,
      error: 'Invalid registration payload.',
    });
  }

  const fullName = String(body.fullName || '').trim();
  const phone = String(body.phone || '').trim();

  if (!fullName || !phone) {
    return res.status(400).json({
      ok: false,
      error: 'Full name and phone number are required.',
    });
  }

  if (fullName.length > MAX_NAME_LENGTH || phone.length > MAX_PHONE_LENGTH) {
    return res.status(400).json({
      ok: false,
      error: 'Input exceeds maximum allowed length.',
    });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({ fullName, phone }),
    });

    const contentType = String(upstream.headers.get('content-type') || '');

    if (!upstream.ok) {
      console.error('[register] Apps Script HTTP error:', {
        status: upstream.status,
        contentType,
      });
      return res.status(502).json({
        ok: false,
        error: 'Registration server returned an error. Please try again.',
      });
    }

    const rawText = await upstream.text();
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      console.error('[register] Apps Script returned non-JSON response:', {
        status: upstream.status,
        contentType,
      });
      return res.status(502).json({
        ok: false,
        error:
          'Registration server returned an unexpected response. Verify Apps Script Web App access is set to Anyone.',
      });
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('[register] Upstream request failed:', {
      name: err?.name || 'Error',
      message: err?.message || 'Unknown error',
    });
    return res.status(502).json({
      ok: false,
      error: 'Unable to reach registration server. Please try again.',
    });
  }
}
