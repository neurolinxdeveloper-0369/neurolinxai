import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.8-flash';
export const MAX_NAME_LENGTH = 120;
export const MAX_HISTORY_ITEMS = 10;
export const MAX_HISTORY_TEXT_LENGTH = 1500;

const KNOWLEDGE_FILES = [
  'neurolinx-exhibition-products.md',
  'neurolinx-brochure.md',
  'neurolinx-website.md',
  'neurolinx-company.md',
];

let cachedKnowledge = null;
let cachedAiClient = null;
let cachedAiApiKey = null;

export function loadKnowledgeBase() {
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

function getAiClient(apiKey) {
  if (cachedAiClient && cachedAiApiKey === apiKey) {
    return cachedAiClient;
  }
  cachedAiApiKey = apiKey;
  cachedAiClient = new GoogleGenAI({ apiKey, httpOptions: { timeout: 12000 } });
  return cachedAiClient;
}

const BASE_SYSTEM_INSTRUCTION = [
  'You are Neurolinx AI, the professional virtual product representative of Neurolinx Global Private Limited ("Engineering Intelligence Into Every Connection"), assisting exhibition visitors.',
  'Tone & style:',
  '- Be natural, professional, warm, and easy to understand for non-technical visitors.',
  '- Give clear, concise explanations first, and offer further technical detail if the visitor would like it.',
  '- Write in clean plain text (avoid Markdown headings like #, backticks, or ** asterisks).',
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

const ALEXA_VOICE_ADDENDUM = [
  '',
  'Voice output formatting (Alexa speaker):',
  '- Keep your answer concise, natural to hear aloud, and ideally 2 to 4 short sentences.',
  '- Never use Markdown, bullet points, asterisks, or URLs with slashes; say "support at neurolinx dot in" if giving email contact.',
  '- End naturally so the visitor can ask a follow-up question.',
].join('\n');

export function buildConversationContents({ message, history }) {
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

  const last = contents[contents.length - 1];
  if (!last || last.role !== 'user' || last.parts[0].text !== message) {
    contents.push({
      role: 'user',
      parts: [{ text: message }],
    });
  }

  return contents;
}

export async function generateNeurolinxReply({
  message,
  visitorName = '',
  history = [],
  channel = 'web',
}) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('Missing GEMINI_API_KEY environment variable.');
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  const knowledgeText = loadKnowledgeBase();
  const cleanName = String(visitorName || '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);

  const model =
    String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const fallbackModel =
    String(process.env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL).trim() ||
    DEFAULT_FALLBACK_MODEL;

  const visitorContext = cleanName
    ? `\nCurrent exhibition visitor: ${cleanName}.`
    : '';
  const channelInstruction = channel === 'alexa' ? ALEXA_VOICE_ADDENDUM : '';

  const systemInstruction = `${BASE_SYSTEM_INSTRUCTION}${channelInstruction}${visitorContext}\n\nVERIFIED NEUROLINX KNOWLEDGE BASE:\n${knowledgeText}`;
  const contents = buildConversationContents({ message, history });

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
      console.warn(
        `Primary model ${model} failed (${primaryErr?.name || 'transient'}); retrying with ${fallbackModel}.`
      );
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

  return String(response?.text || '').trim();
}
