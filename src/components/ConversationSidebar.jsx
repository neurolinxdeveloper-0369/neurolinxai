import {
  LogOut,
  MessageSquare,
  PanelLeftClose,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react';

export default function ConversationSidebar({
  conversations,
  activeConversationId,
  isCollapsed,
  isMobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onFinishVisit,
}) {
  return (
    <>
      {isMobileOpen && (
        <div
          className="nlx-sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`nlx-sidebar${isCollapsed ? ' is-collapsed' : ''}${
          isMobileOpen ? ' is-mobile-open' : ''
        }`}
        aria-label="Conversation history"
      >
        <div className="nlx-sidebar-top">
          <div className="nlx-sidebar-brand" aria-label="Neurolinx AI">
            <span className="nlx-sidebar-mark" aria-hidden="true">
              <Sparkles size={16} strokeWidth={2} />
            </span>
            <span className="nlx-sidebar-brand-text">NEUROLINX AI</span>
          </div>

          <button
            type="button"
            className="nlx-sidebar-icon-btn nlx-desktop-only"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose size={18} strokeWidth={1.9} />
          </button>

          <button
            type="button"
            className="nlx-sidebar-icon-btn nlx-mobile-only"
            onClick={onCloseMobile}
            aria-label="Close menu"
            title="Close menu"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="nlx-sidebar-actions">
          <button
            type="button"
            className="nlx-new-chat-btn"
            onClick={onNewChat}
          >
            <SquarePen size={16} strokeWidth={2} aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="nlx-recents-section">
          <h2 className="nlx-recents-heading">Recents</h2>

          {conversations.length === 0 ? (
            <p className="nlx-recents-empty">No recent conversations yet</p>
          ) : (
            <ul className="nlx-recents-list" role="list">
              {conversations.map((conv) => {
                const isActive = conv.conversationId === activeConversationId;
                return (
                  <li key={conv.conversationId}>
                    <button
                      type="button"
                      className={`nlx-recent-item${isActive ? ' is-active' : ''}`}
                      onClick={() => onSelectConversation(conv.conversationId)}
                      title={conv.title}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <MessageSquare
                        size={15}
                        strokeWidth={1.9}
                        className="nlx-recent-icon"
                        aria-hidden="true"
                      />
                      <span className="nlx-recent-title">{conv.title}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {onFinishVisit && (
          <div className="nlx-sidebar-footer">
            <button
              type="button"
              className="nlx-finish-visit-btn"
              onClick={onFinishVisit}
              title="Log out"
            >
              <LogOut size={15} strokeWidth={2} aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
