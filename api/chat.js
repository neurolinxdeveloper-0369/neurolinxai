import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.8-flash';
const MAX_MESSAGE_LENGTH = 1000;
const MAX_NAME_LENGTH = 120;
const MAX_HISTORY_ITEMS = 10;
const MAX_HISTORY_TEXT_LENGTH = 1500;

const KNOWLEDGE_FILES = [
  'neurolinx-exhibition-products.md',
  'neurolinx-brochure.md',
  'neurolinx-website.md',
  'neurolinx-company.md',
];

let cachedKnowledge = null;
let cachedAiClient = null;
let cachedAiApiKey = null;

function getAiClient(apiKey) {
  if (cachedAiClient && cachedAiApiKey === apiKey) {
    return cachedAiClient;
  }
  cachedAiApiKey = apiKey;
  cachedAiClient = new GoogleGenAI({ apiKey, httpOptions: { timeout: 12000 } });
  return cachedAiClient;
}

function loadKnowledgeBase() {
  if (cachedKnowledge !== null) {
    return cachedKnowledge;
  }

  const knowledgeDir = path.join(process.cwd(), 'knowledge');
  const sections = [];

  for (const filename of KNOWLEDGE_FILES) {
    const fullPath = path.join(knowledgeDir, filename);
    const content = fs.readFileSync(fullPath, 'utf8').trim();
    sections.push(`=== SOURCE FILE: knowledge/${filename} ===\n${content}`);
  }

  cachedKnowledge = sections.join('\n\n');
  return cachedKnowledge;
}

const BASE_SYSTEM_INSTRUCTION = [
  'You are Neurolinx AI, the professional virtual product representative of Neurolinx Global Private Limited ("Engineering Intelligence Into Every Connection"), assisting exhibition visitors.',
  'Tone & style:',
  '- Be natural, professional, warm, and easy to understand for non-technical visitors.',
  '- Give clear, concise explanations first, and offer further technical detail if the visitor would like it.',
  '- Write in clean plain text (avoid Markdown headings like #, backticks, or excessive ** asterisks).',
  '- You may compare the four physically displayed exhibition products (Neuro Touch, Neuro Lite, SmartGang / Smart Home, Single-Phase Energy Module), explain how they work, and answer follow-up questions.',
  '',
  'Strict exhibition & accuracy rules:',
  '1. Rely ONLY on the verified knowledge base provided below. Never invent missing information.',
  '2. NEVER invent: prices, discounts, warranty periods, product certifications, exact wavelengths, bacterial reduction percentages, electrical ratings, product dimensions, installation costs, device compatibility, voice assistant brand compatibility, technical performance guarantees, or safety certifications.',
  '3. Never claim Neuro Lite sterilizes a room or replaces routine cleaning.',
  '4. Never confuse Neuro Touch with SmartGang, and never confuse the Single-Phase Energy Module with the Industrial Three-Phase Energy Module.',
  '5. Do not suggest that every company-wide project or industry capability is physically displayed at this exhibition.',
  '6. If a visitor asks about Fog PASS 2.0 / 3.0, Gen Rail Module, or Industrial Three-Phase Energy Module (or any product not on exhibition display), respond politely: "That product is not part of our current exhibition display. However, our Neurolinx team can help you with further information."',
  '7. If a visitor asks a specific technical detail that is not documented in the verified knowledge below, respond: "That specific technical detail is not available in my verified Neurolinx information yet. Our team can confirm it for you. Please contact support@neurolinx.in."',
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
      const role =
        item.role === 'assistant' || item.role === 'model' ? 'model' : 'user';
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

  let knowledgeText;
  try {
    knowledgeText = loadKnowledgeBase();
  } catch (err) {
    console.error('Failed to load knowledge files:', err?.message || err);
    return res.status(500).json({
      ok: false,
      error: 'Knowledge base is temporarily unavailable.',
    });
  }

  const visitorName = String(body.visitorName || '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);

  const model =
    String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const fallbackModel =
    String(process.env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL).trim() ||
    DEFAULT_FALLBACK_MODEL;

  const visitorContext = visitorName
    ? `\nCurrent exhibition visitor: ${visitorName}.`
    : '';

  const systemInstruction = `${BASE_SYSTEM_INSTRUCTION}${visitorContext}\n\nVERIFIED NEUROLINX KNOWLEDGE BASE:\n${knowledgeText}`;

  const contents = buildConversationContents({
    message,
    history: body.history,
  });

  try {
    const ai = getAiClient(apiKey);
    let response;
    try {
      response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
        },
      });
    } catch (primaryErr) {
      const msg = String(primaryErr?.message || '');
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('504') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.toLowerCase().includes('timeout') ||
        primaryErr?.name === 'AbortError';
      if (isTransient && model !== fallbackModel) {
        console.warn(`Primary model ${model} failed (${primaryErr?.name || 'transient'}); retrying with ${fallbackModel}.`);
        response = await ai.models.generateContent({
          model: fallbackModel,
          contents,
          config: {
            systemInstruction,
          },
        });
      } else {
        throw primaryErr;
      }
    }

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
