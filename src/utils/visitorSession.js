const SESSION_KEY = 'neurolinx_visitor_session';

export function saveVisitorSession({ registrationId, visitorName }) {
  if (typeof window === 'undefined') return;
  const cleanName = String(visitorName || '').trim();
  const cleanId = String(registrationId || '').trim();
  if (!cleanName || !cleanId) return;

  try {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        registrationId: cleanId,
        visitorName: cleanName,
      })
    );
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}

export function loadVisitorSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const visitorName = String(parsed?.visitorName || '').trim();
    const registrationId = String(parsed?.registrationId || '').trim();
    if (!visitorName || !registrationId) {
      return null;
    }
    return { registrationId, visitorName };
  } catch {
    return null;
  }
}

export function clearVisitorSession() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem('neurolinx_visitor_name');
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}
