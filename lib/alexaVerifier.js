import crypto from 'node:crypto';

const MAX_TIMESTAMP_DRIFT_MS = 150 * 1000;
const certCache = new Map();

export function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? String(value[0] || '') : String(value || '');
    }
  }
  return '';
}

export function validateCertificateUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.hostname.toLowerCase() !== 's3.amazonaws.com') return false;
  if (parsed.port !== '' && parsed.port !== '443') return false;
  if (parsed.pathname.includes('..')) return false;
  if (!parsed.pathname.startsWith('/echo.api/')) return false;

  return true;
}

async function fetchCertificatePem(certUrl, fetchImpl = fetch) {
  if (certCache.has(certUrl)) {
    return certCache.get(certUrl);
  }

  const response = await fetchImpl(certUrl);
  if (!response.ok) {
    throw new Error(`Certificate download failed with status ${response.status}`);
  }
  const pem = await response.text();
  if (!pem || !pem.includes('BEGIN CERTIFICATE')) {
    throw new Error('Downloaded certificate is not valid PEM.');
  }
  certCache.set(certUrl, pem);
  return pem;
}

export function clearCertificateCache() {
  certCache.clear();
}

export async function verifyAlexaCertificateAndSignature({
  rawBody,
  headers,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  const certUrl = getHeader(headers, 'signaturecertchainurl');
  if (!validateCertificateUrl(certUrl)) {
    const err = new Error('Invalid Alexa SignatureCertChainUrl.');
    err.code = 'INVALID_CERT_URL';
    throw err;
  }

  const sig256 = getHeader(headers, 'signature-256');
  const sigSha1 = getHeader(headers, 'signature');
  const signature = sig256 || sigSha1;
  const algorithm = sig256 ? 'RSA-SHA256' : 'RSA-SHA1';

  if (!signature) {
    const err = new Error('Missing Alexa request signature header.');
    err.code = 'MISSING_SIGNATURE';
    throw err;
  }

  const pem = await fetchCertificatePem(certUrl, fetchImpl);
  const cert = new crypto.X509Certificate(pem);

  const validFrom = Date.parse(cert.validFrom);
  const validTo = Date.parse(cert.validTo);
  if (Number.isNaN(validFrom) || Number.isNaN(validTo) || nowMs < validFrom || nowMs > validTo) {
    const err = new Error('Alexa signing certificate is expired or not yet valid.');
    err.code = 'EXPIRED_CERT';
    throw err;
  }

  const san = String(cert.subjectAltName || '');
  if (!san.includes('DNS:echo-api.amazon.com')) {
    const err = new Error('Alexa signing certificate SAN mismatch.');
    err.code = 'INVALID_CERT_SAN';
    throw err;
  }

  const verifier = crypto.createVerify(algorithm);
  verifier.update(rawBody);
  verifier.end();

  const isValid = verifier.verify(cert.publicKey, signature.trim(), 'base64');
  if (!isValid) {
    const err = new Error('Alexa request signature verification failed.');
    err.code = 'INVALID_SIGNATURE';
    throw err;
  }
}

export async function verifyAlexaRequest({
  rawBody,
  body,
  headers,
  expectedSkillId,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  const skillId = String(expectedSkillId || '').trim();
  if (!skillId) {
    const err = new Error('ALEXA_SKILL_ID is not configured.');
    err.code = 'MISSING_SKILL_ID';
    throw err;
  }

  const requestAppId = String(
    body?.session?.application?.applicationId ||
      body?.context?.System?.application?.applicationId ||
      ''
  ).trim();

  if (!requestAppId || requestAppId !== skillId) {
    const err = new Error('Alexa applicationId mismatch.');
    err.code = 'INVALID_APP_ID';
    throw err;
  }

  const rawTimestamp = String(body?.request?.timestamp || '').trim();
  const reqTimeMs = Date.parse(rawTimestamp);
  if (
    !rawTimestamp ||
    Number.isNaN(reqTimeMs) ||
    Math.abs(nowMs - reqTimeMs) > MAX_TIMESTAMP_DRIFT_MS
  ) {
    const err = new Error('Alexa request timestamp is missing or outside tolerance.');
    err.code = 'EXPIRED_TIMESTAMP';
    throw err;
  }

  await verifyAlexaCertificateAndSignature({
    rawBody,
    headers,
    fetchImpl,
    nowMs,
  });
}
