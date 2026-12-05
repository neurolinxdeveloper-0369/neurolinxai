export async function sendChatMessage({
  message,
  visitorName,
  history,
}) {
  const endpoint = (import.meta.env.VITE_CHAT_API_URL || '/api/chat').trim();

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message,
      visitorName,
      history,
    }),
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON response (e.g. when running Vite dev without Vercel serverless runtime)
  }

  if (!response.ok || !data || data.ok === false) {
    throw new Error(
      (data && data.error) ||
        'Unable to get a response from Neurolinx AI right now.'
    );
  }

  const reply = String(data.reply || data.answer || data.message || '').trim();
  if (!reply) {
    throw new Error('Received an empty response from Neurolinx AI.');
  }

  return reply;
}
