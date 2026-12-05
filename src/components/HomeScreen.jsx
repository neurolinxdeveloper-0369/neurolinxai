import { useState, useRef, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Loader2,
  LogOut,
  Mic,
  Sparkles,
} from 'lucide-react';
import { loadVisitorSession } from '../utils/visitorSession.js';
import { sendChatMessage } from '../utils/chatApi.js';

const DEFAULT_VISITOR_NAME = 'Aakash';

const SUGGESTED_QUESTIONS = [
  {
    id: 'about',
    title: 'About Neurolinx',
    question: 'Tell me about Neurolinx',
  },
  {
    id: 'neuro-touch',
    title: 'Neuro Touch',
    question: 'Explore Neuro Touch',
  },
  {
    id: 'neuro-lite',
    title: 'Neuro Lite',
    question: 'Discover Neuro Lite',
  },
];

export function resolveVisitorName(propName) {
  if (propName && propName.trim()) {
    return propName.trim();
  }

  const session = loadVisitorSession();
  if (session?.visitorName) {
    return session.visitorName;
  }

  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const queryName = params.get('name');
    if (queryName && queryName.trim()) {
      return queryName.trim();
    }
  }

  return DEFAULT_VISITOR_NAME;
}

export function resolveRegistrationId(propId) {
  if (propId && propId.trim()) {
    return propId.trim();
  }
  const session = loadVisitorSession();
  return session?.registrationId || '';
}

export default function HomeScreen({ visitorName, registrationId, onExit }) {
  const displayName = resolveVisitorName(visitorName);
  const activeRegistrationId = resolveRegistrationId(registrationId);

  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState([]);
  const [isResponding, setIsResponding] = useState(false);
  const [chatError, setChatError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState(false);

  const isRespondingRef = useRef(false);
  const textareaRef = useRef(null);
  const threadEndRef = useRef(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [query]);

  useEffect(() => {
    if (messages.length > 0 || isResponding) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isResponding]);

  const submitMessage = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim();
      if (!text || isResponding || isRespondingRef.current) return;

      isRespondingRef.current = true;
      setIsResponding(true);
      setChatError('');
      setVoiceNotice(false);
      setQuery('');

      const userMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text,
      };

      const updatedHistory = [...messages, userMessage];
      setMessages(updatedHistory);

      try {
        const reply = await sendChatMessage({
          message: text,
          visitorName: displayName,
          history: updatedHistory.map(({ role, text: content }) => ({
            role,
            content,
          })),
        });

        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            text: reply,
          },
        ]);
      } catch (err) {
        setChatError(
          err && err.message
            ? err.message
            : 'Unable to reach Neurolinx AI right now. Please try again.'
        );
      } finally {
        isRespondingRef.current = false;
        setIsResponding(false);
      }
    },
    [activeRegistrationId, displayName, isResponding, messages]
  );

  const trimmedQuery = query.trim();
  const canSend = trimmedQuery.length > 0 && !isResponding;

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!canSend) return;
    submitMessage(trimmedQuery);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        submitMessage(trimmedQuery);
      }
    }
  };

  const handleVoiceClick = () => {
    setVoiceNotice((prev) => !prev);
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

        {onExit && (
          <button
            type="button"
            className="nlx-exit-btn"
            onClick={onExit}
            title="Start a new visitor registration"
          >
            <LogOut size={15} strokeWidth={2} aria-hidden="true" />
            <span>Log out</span>
          </button>
        )}
      </header>

      <main className="nlx-main">
        <section className="nlx-hero" aria-labelledby="welcome-heading">
          <div className="nlx-welcome-block">
            <h1 id="welcome-heading" className="nlx-heading">
              Welcome to Neurolinx AI, {displayName}!
            </h1>
            <p className="nlx-tagline">
              Engineering Intelligence Into Every Connection
            </p>
            <p className="nlx-intro">
              Hello! I&apos;m your Neurolinx AI assistant. I&apos;m here to help
              you discover our technology, explore our products and answer your
              questions.
            </p>
            <p className="nlx-subheading">
              What would you like to discover today?
            </p>
          </div>

          <div
            className="nlx-suggestions"
            role="group"
            aria-label="Suggested questions"
          >
            {SUGGESTED_QUESTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nlx-chip"
                onClick={() => submitMessage(item.question)}
                disabled={isResponding}
              >
                <span className="nlx-chip-title">{item.title}</span>
                <span className="nlx-chip-question">{item.question}</span>
              </button>
            ))}
          </div>

          {(messages.length > 0 || isResponding || chatError) && (
            <div
              className="nlx-thread"
              aria-live="polite"
              aria-label="Conversation"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`nlx-msg nlx-msg-${msg.role}`}
                >
                  <div className="nlx-msg-bubble">{msg.text}</div>
                </div>
              ))}

              {isResponding && (
                <div className="nlx-msg nlx-msg-assistant">
                  <div className="nlx-msg-bubble nlx-msg-loading">
                    <Loader2
                      size={16}
                      strokeWidth={2.2}
                      className="nlx-spin"
                      aria-hidden="true"
                    />
                    <span>Neurolinx AI is thinking...</span>
                  </div>
                </div>
              )}

              {chatError && (
                <div className="nlx-chat-error" role="alert">
                  <AlertCircle size={17} strokeWidth={2} aria-hidden="true" />
                  <span>{chatError}</span>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}

          <form
            className="nlx-composer"
            onSubmit={handleSubmit}
            role="search"
            aria-label="Ask Neurolinx AI"
          >
            <textarea
              ref={textareaRef}
              className="nlx-input"
              rows={1}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (voiceNotice) setVoiceNotice(false);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask me anything about Neurolinx..."
              aria-label="Ask me anything about Neurolinx"
              disabled={isResponding}
            />

            <div className="nlx-actions">
              <button
                type="button"
                className={`nlx-icon-btn nlx-mic-btn${voiceNotice ? ' is-active' : ''}`}
                onClick={handleVoiceClick}
                aria-label="Voice input (coming soon)"
                title="Voice input coming soon"
              >
                <Mic size={19} strokeWidth={1.9} />
              </button>

              <button
                type="submit"
                className="nlx-icon-btn nlx-send-btn"
                disabled={!canSend}
                aria-label="Send message"
                title="Send"
              >
                {isResponding ? (
                  <Loader2
                    size={18}
                    strokeWidth={2.2}
                    className="nlx-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp size={19} strokeWidth={2.2} />
                )}
              </button>
            </div>
          </form>

          {voiceNotice && (
            <p className="nlx-status" role="status" aria-live="polite">
              Voice input will be available once audio capture is connected.
            </p>
          )}
        </section>
      </main>

      <footer className="nlx-footer">
        <span className="nlx-footer-brand">Powered by Neurolinx AI</span>
        <span className="nlx-footer-sep" aria-hidden="true">
          &middot;
        </span>
        <span>Engineering Intelligence Into Every Connection</span>
      </footer>
    </div>
  );
}
