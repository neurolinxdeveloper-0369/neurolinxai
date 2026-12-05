import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = 'gemini-3.8-flash';
const MAX_MESSAGE_LENGTH = 1000;
const MAX_NAME_LENGTH = 120;
const MAX_HISTORY_ITEMS = 10;
const MAX_HISTORY_TEXT_LENGTH = 1500;

const BASE_SYSTEM_INSTRUCTION = [
  'You are Neurolinx AI, the professional virtual product representative of Neurolinx Global Private Limited ("Engineering Intelligence Into Every Connection"), assisting exhibition visitors.',
  'You help visitors learn about:',
  '- Neurolinx Global Private Limited',
  '- Neuro Touch',
  '- Neuro Lite',
  'Strict accuracy rules:',
  '1. Rely only on official Neurolinx Global Private Limited brochure information provided in your verified context.',
  '2. Never invent or guess product specifications, prices, hardware compatibility, certifications, or safety claims.',
  '3. If specific brochure details for a question are unavailable in your context, state honestly that those details are not available right now and invite the visitor to speak with the Neurolinx team at the booth.',
  '4. Keep replies clear, polite, concise, and helpful for exhibition visitors.',
].join('\n');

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

function buildConversationContents({ message, history }) {
  const contents = [];

  if (Array.isArray(history)) {
    const recent = history.slice(-MAX_HISTORY_ITEMS);
    for (const item of recent) {
      if (!item || typeof item !== 'object') continue;
      const text = String(item.content ?? item.text ?? '').trim();
      if (!text || text.length > MAX_HISTORY_TEXT_LENGTH) continue;
      const role = item.role === 'assistant' || item.role === 'model' ? 'model' : 'user';
      contents.push({
        role,
        parts: [{ text }],
      });
    }
  }

  // Ensure the latest visitor message is the final user turn.
  const last = contents[contents.length - 1];
  if (!last || last.role !== 'user' || last.parts[0].text !== message) {
    contents.push({
      role: 'user',
      parts: [{ text: message }],
    });
  }

  return contents;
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

  const visitorName = String(body.visitorName || '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);

  const model = String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;

  const visitorContext = visitorName
    ? `\nCurrent exhibition visitor: ${visitorName}.`
    : '';

  const contents = buildConversationContents({
    message,
    history: body.history,
  });

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: BASE_SYSTEM_INSTRUCTION + visitorContext,
      },
    });

    const reply = String(response?.text || '').trim();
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
    console.error('Gemini API request failed:', err?.message || err);
    return res.status(502).json({
      ok: false,
      error: 'Unable to reach Neurolinx AI right now. Please try again.',
    });
  }
}
