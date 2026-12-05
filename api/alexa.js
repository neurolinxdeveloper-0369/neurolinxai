import { generateNeurolinxReply } from '../lib/neurolinxGemini.js';
import { verifyAlexaRequest } from '../lib/alexaVerifier.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_RAW_BODY_BYTES = 32 * 1024;
const MAX_SESSION_HISTORY_ITEMS = 6;
const MAX_QUESTION_LENGTH = 500;

function buildAlexaResponse({
  speechText,
  repromptText = null,
  shouldEndSession = false,
  sessionAttributes = {},
}) {
  const response = {
    shouldEndSession,
  };

  if (speechText) {
    response.outputSpeech = {
      type: 'PlainText',
      text: speechText,
    };
  }

  if (repromptText && !shouldEndSession) {
    response.reprompt = {
      outputSpeech: {
        type: 'PlainText',
        text: repromptText,
      },
    };
  }

  return {
    version: '1.0',
    sessionAttributes,
    response,
  };
}

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return Buffer.from(req.body, 'utf8');
  }
  if (req.body && typeof req.body === 'object') {
    return Buffer.from(JSON.stringify(req.body), 'utf8');
  }

  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_RAW_BODY_BYTES) {
        const err = new Error('Request payload too large.');
        err.code = 'PAYLOAD_TOO_LARGE';
        throw err;
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks);
  }

  return Buffer.alloc(0);
}

export function createAlexaHandler({
  fetchImpl = fetch,
  nowMs = () => Date.now(),
  replyGenerator = generateNeurolinxReply,
} = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') {
      return res.status(405).json({
        ok: false,
        error: 'Method not allowed.',
      });
    }

    const expectedSkillId = String(process.env.ALEXA_SKILL_ID || '').trim();
    if (!expectedSkillId) {
      console.error('[alexa] Missing ALEXA_SKILL_ID environment variable.');
      return res.status(500).json({
        ok: false,
        error: 'Alexa skill is not configured yet.',
      });
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req);
    } catch (err) {
      if (err?.code === 'PAYLOAD_TOO_LARGE') {
        return res.status(413).json({
          ok: false,
          error: 'Request payload too large.',
        });
      }
      return res.status(400).json({
        ok: false,
        error: 'Unable to read request body.',
      });
    }

    let envelope;
    try {
      envelope = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({
        ok: false,
        error: 'Invalid JSON request.',
      });
    }

    try {
      await verifyAlexaRequest({
        rawBody,
        body: envelope,
        headers: req.headers,
        expectedSkillId,
        fetchImpl,
        nowMs: nowMs(),
      });
    } catch (err) {
      console.warn('[alexa] Request verification rejected:', err?.code || err?.message);
      return res.status(403).json({
        ok: false,
        error: 'Forbidden: invalid Alexa request.',
      });
    }

    const requestType = envelope?.request?.type;
    const sessionAttributes = {
      ...(envelope?.session?.attributes &&
      typeof envelope.session.attributes === 'object'
        ? envelope.session.attributes
        : {}),
    };

    if (requestType === 'LaunchRequest') {
      return res.status(200).json(
        buildAlexaResponse({
          speechText:
            'Welcome to Neurolinx AI, your exhibition assistant for Neurolinx Global Private Limited. You can ask me about Neuro Touch, Neuro Lite, SmartGang, or the Single-Phase Energy Module. What would you like to explore?',
          repromptText: 'What would you like to ask about Neurolinx?',
          shouldEndSession: false,
          sessionAttributes,
        })
      );
    }

    if (requestType === 'SessionEndedRequest') {
      return res.status(200).json({
        version: '1.0',
        response: { shouldEndSession: true },
      });
    }

    if (requestType !== 'IntentRequest') {
      return res.status(400).json({
        ok: false,
        error: 'Unsupported Alexa request type.',
      });
    }

    const intentName = envelope?.request?.intent?.name;

    if (intentName === 'AMAZON.HelpIntent') {
      return res.status(200).json(
        buildAlexaResponse({
          speechText:
            'I can answer questions about Neurolinx Global Private Limited and our four exhibition products: Neuro Touch, Neuro Lite, SmartGang, and the Single-Phase Energy Module. What would you like to know?',
          repromptText: 'What would you like to ask about Neurolinx?',
          shouldEndSession: false,
          sessionAttributes,
        })
      );
    }

    if (
      intentName === 'AMAZON.StopIntent' ||
      intentName === 'AMAZON.CancelIntent'
    ) {
      return res.status(200).json(
        buildAlexaResponse({
          speechText:
            'Thank you for visiting Neurolinx AI. Have a great time at the exhibition!',
          shouldEndSession: true,
          sessionAttributes: {},
        })
      );
    }

    if (intentName === 'AMAZON.FallbackIntent') {
      return res.status(200).json(
        buildAlexaResponse({
          speechText:
            "Sorry, I didn't quite catch that. You can ask me about Neuro Touch, Neuro Lite, SmartGang, the Single-Phase Energy Module, or Neurolinx Global Private Limited.",
          repromptText: 'What would you like to explore today?',
          shouldEndSession: false,
          sessionAttributes,
        })
      );
    }

    if (intentName === 'AskNeurolinxIntent') {
      const question = String(
        envelope?.request?.intent?.slots?.question?.value || ''
      )
        .trim()
        .slice(0, MAX_QUESTION_LENGTH);

      if (!question) {
        return res.status(200).json(
          buildAlexaResponse({
            speechText:
              "I didn't catch your question. You can ask me about Neuro Touch, Neuro Lite, SmartGang, or the Single-Phase Energy Module.",
            repromptText: 'What would you like to ask about Neurolinx?',
            shouldEndSession: false,
            sessionAttributes,
          })
        );
      }

      const priorHistory = Array.isArray(sessionAttributes.history)
        ? sessionAttributes.history.slice(-MAX_SESSION_HISTORY_ITEMS)
        : [];

      try {
        const reply = await replyGenerator({
          message: question,
          history: priorHistory,
          channel: 'alexa',
        });

        const safeReply =
          reply ||
          "I couldn't generate a response right now. Please try asking again.";

        const updatedHistory = [
          ...priorHistory,
          { role: 'user', content: question },
          { role: 'assistant', content: safeReply },
        ].slice(-MAX_SESSION_HISTORY_ITEMS);

        return res.status(200).json(
          buildAlexaResponse({
            speechText: safeReply,
            repromptText: 'Would you like to ask anything else about Neurolinx?',
            shouldEndSession: false,
            sessionAttributes: {
              ...sessionAttributes,
              history: updatedHistory,
            },
          })
        );
      } catch (err) {
        console.error('[alexa] Gemini reply failed:', err?.message || err);
        return res.status(200).json(
          buildAlexaResponse({
            speechText:
              "I'm having trouble connecting to Neurolinx AI right now. Please try asking again in a moment.",
            repromptText: 'Would you like to try your question again?',
            shouldEndSession: false,
            sessionAttributes,
          })
        );
      }
    }

    return res.status(200).json(
      buildAlexaResponse({
        speechText:
          'You can ask me about Neuro Touch, Neuro Lite, SmartGang, the Single-Phase Energy Module, or Neurolinx Global Private Limited.',
        repromptText: 'What would you like to explore?',
        shouldEndSession: false,
        sessionAttributes,
      })
    );
  };
}

export default createAlexaHandler();
