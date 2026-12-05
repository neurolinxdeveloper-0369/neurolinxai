import { generateNeurolinxReply } from '../lib/neurolinxGemini.js';

const MAX_MESSAGE_LENGTH = 1000;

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

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.error('Missing GEMINI_API_KEY environment variable.');
    return res.status(500).json({
      ok: false,
      error: 'AI assistant is not configured yet.',
    });
  }

  const body = parseBody(req.body);
  if (!body) {
    return res.status(400).json({
      ok: false,
      error: 'Invalid request payload.',
    });
  }

  const message = String(body.message || '').trim();
  if (!message) {
    return res.status(400).json({
      ok: false,
      error: 'Please enter a message before sending.',
    });
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      ok: false,
      error: 'Message is too long. Please keep it under 1000 characters.',
    });
  }

  try {
    const reply = await generateNeurolinxReply({
      message,
      visitorName: body.visitorName,
      history: body.history,
      channel: 'web',
    });

    if (!reply) {
      return res.status(502).json({
        ok: false,
        error: 'Neurolinx AI returned an empty response. Please try again.',
      });
    }

    return res.status(200).json({
      ok: true,
      reply,
    });
  } catch (err) {
    if (err?.code === 'ENOENT') {
      console.error('Failed to load knowledge files:', err?.message || err);
      return res.status(500).json({
        ok: false,
        error: 'Knowledge base is temporarily unavailable.',
      });
    }

    console.error('Gemini API request failed:', err?.message || err);
    return res.status(502).json({
      ok: false,
      error: 'Unable to reach Neurolinx AI right now. Please try again.',
    });
  }
}
