import { useState, useRef, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Loader2,
  LogOut,
  Menu,
  Mic,
  PanelLeftOpen,
} from 'lucide-react';
import { loadVisitorSession } from '../utils/visitorSession.js';
import { sendChatMessage } from '../utils/chatApi.js';
import { EXHIBITION_CATEGORIES } from '../data/exhibitionQuestions.js';
import {
  createConversationId,
  loadActiveConversationId,
  loadConversations,
  saveActiveConversationId,
  upsertConversationMessage,
} from '../utils/conversationStore.js';
import ConversationSidebar from './ConversationSidebar.jsx';

const DEFAULT_VISITOR_NAME = 'Aakash';

function renderFormattedMessage(text) {
  const cleaned = String(text || '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1');

  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part.replace(/\*\*/g, '');
  });
}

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
  if (propId && String(propId).trim()) {
    return String(propId).trim();
  }
  const session = loadVisitorSession();
  return session?.registrationId || '';
}

export default function HomeScreen({ visitorName, registrationId, onExit }) {
  const displayName = resolveVisitorName(visitorName);
  const activeRegistrationId = resolveRegistrationId(registrationId);

  const [conversations, setConversations] = useState(() =>
    loadConversations(activeRegistrationId)
  );
  const [activeConversationId, setActiveConversationId] = useState(() => {
    const storedId = loadActiveConversationId(activeRegistrationId);
    const list = loadConversations(activeRegistrationId);
    return storedId && list.some((c) => c.conversationId === storedId)
      ? storedId
      : null;
  });

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [activeCategoryId, setActiveCategoryId] = useState(
    EXHIBITION_CATEGORIES[0].id
  );
  const [showSuggestions, setShowSuggestions] = useState(
    () => !loadActiveConversationId(activeRegistrationId)
  );
  const [query, setQuery] = useState('');
  const [isResponding, setIsResponding] = useState(false);
  const [chatError, setChatError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState(false);

  const isRespondingRef = useRef(false);
  const textareaRef = useRef(null);
  const threadEndRef = useRef(null);

  const activeConversation =
    conversations.find((c) => c.conversationId === activeConversationId) ||
    null;
  const messages = activeConversation ? activeConversation.messages : [];

  const activeCategory =
    EXHIBITION_CATEGORIES.find((cat) => cat.id === activeCategoryId) ||
    EXHIBITION_CATEGORIES[0];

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
  }, [messages.length, isResponding]);

  const handleNewChat = useCallback(() => {
    if (isRespondingRef.current) return;
    setActiveConversationId(null);
    saveActiveConversationId(activeRegistrationId, null);
    setChatError('');
    setVoiceNotice(false);
    setQuery('');
    setShowSuggestions(true);
    setIsMobileSidebarOpen(false);
  }, [activeRegistrationId]);

  const handleSelectConversation = useCallback(
    (conversationId) => {
      if (isRespondingRef.current) return;
      setActiveConversationId(conversationId);
      saveActiveConversationId(activeRegistrationId, conversationId);
      setChatError('');
      setVoiceNotice(false);
      setShowSuggestions(false);
      setIsMobileSidebarOpen(false);
    },
    [activeRegistrationId]
  );

  const handleFinishVisit = useCallback(() => {
    if (isRespondingRef.current) return;
    const confirmed = window.confirm(
      'Finish this visit and switch to a new visitor registration?'
    );
    if (!confirmed) return;

    saveActiveConversationId(activeRegistrationId, null);
    setIsMobileSidebarOpen(false);
    if (onExit) onExit();
  }, [activeRegistrationId, onExit]);

  const submitMessage = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim();
      if (!text || isResponding || isRespondingRef.current) return;

      isRespondingRef.current = true;
      setIsResponding(true);
      setChatError('');
      setVoiceNotice(false);
      setQuery('');
      setShowSuggestions(false);

      const targetConvId = activeConversationId || createConversationId();
      if (!activeConversationId) {
        setActiveConversationId(targetConvId);
        saveActiveConversationId(activeRegistrationId, targetConvId);
      }

      const previousHistory = activeConversation
        ? activeConversation.messages.map(({ role, content }) => ({
            role,
            content,
          }))
        : [];

      const updatedAfterUser = upsertConversationMessage({
        registrationId: activeRegistrationId,
        conversations,
        conversationId: targetConvId,
        role: 'user',
        content: text,
        firstQuestionTitle: text,
      });
      setConversations(updatedAfterUser);

      const requestHistory = [
        ...previousHistory,
        { role: 'user', content: text },
      ];

      try {
        const reply = await sendChatMessage({
          message: text,
          visitorName: displayName,
          history: requestHistory,
        });

        setConversations((prev) =>
          upsertConversationMessage({
            registrationId: activeRegistrationId,
            conversations: prev,
            conversationId: targetConvId,
            role: 'assistant',
            content: reply,
          })
        );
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
    [
      activeConversation,
      activeConversationId,
      activeRegistrationId,
      conversations,
      displayName,
      isResponding,
    ]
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
    <div className="nlx-layout">
      <ConversationSidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        isCollapsed={isSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        onToggleCollapse={() => setIsSidebarCollapsed(true)}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onFinishVisit={handleFinishVisit}
      />

      <div className="nlx-shell nlx-workspace">
        <header className="nlx-header">
          <div className="nlx-header-left">
            <button
              type="button"
              className="nlx-menu-btn nlx-mobile-only"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open menu"
              title="Open menu"
            >
              <Menu size={20} strokeWidth={2} />
            </button>

            {isSidebarCollapsed && (
              <button
                type="button"
                className="nlx-menu-btn nlx-desktop-only"
                onClick={() => setIsSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen size={19} strokeWidth={1.9} />
              </button>
            )}
          </div>

          {onExit && (
            <button
              type="button"
              className="nlx-exit-btn"
              onClick={handleFinishVisit}
              title="Finish Visit / New Visitor"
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
              <p className="nlx-subheading">
                What would you like to explore today?
              </p>
            </div>

            {messages.length > 0 && (
              <div className="nlx-toggle-row">
                <button
                  type="button"
                  className="nlx-toggle-btn"
                  onClick={() => setShowSuggestions((prev) => !prev)}
                  aria-expanded={showSuggestions}
                >
                  <span>
                    {showSuggestions
                      ? 'Hide suggested questions'
                      : 'Suggested questions'}
                  </span>
                  {showSuggestions ? (
                    <ChevronUp size={16} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {showSuggestions && (
              <div className="nlx-explore-panel">
                <div
                  className="nlx-categories"
                  role="tablist"
                  aria-label="Exhibition categories"
                >
                  {EXHIBITION_CATEGORIES.map((category) => {
                    const isActive = category.id === activeCategory.id;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`nlx-cat-pill${isActive ? ' is-active' : ''}`}
                        onClick={() => setActiveCategoryId(category.id)}
                      >
                        {category.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="nlx-question-chips"
                  role="tabpanel"
                  aria-label={activeCategory.label}
                >
                  {activeCategory.questions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      className="nlx-q-chip"
                      onClick={() => submitMessage(question)}
                      disabled={isResponding}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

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
                    <div className="nlx-msg-bubble">
                    {renderFormattedMessage(msg.content)}
                  </div>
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
    </div>
  );
}
