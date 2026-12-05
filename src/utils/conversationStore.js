const CONVERSATIONS_KEY = 'neurolinx_conversations';
const ACTIVE_CONVERSATION_KEY = 'neurolinx_active_conversation_id';
const MAX_CONVERSATIONS = 50;
const MAX_TITLE_LENGTH = 46;

export function generateConversationTitle(firstQuestion) {
  const cleaned = String(firstQuestion || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New conversation';
  if (cleaned.length <= MAX_TITLE_LENGTH) return cleaned;
  return `${cleaned.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

export function createConversationId() {
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadConversations() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof item.conversationId === 'string' &&
          Array.isArray(item.messages)
      )
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, MAX_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function saveConversations(conversations) {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = [...conversations]
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, MAX_CONVERSATIONS);
    window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or access errors in restricted environments.
  }
}

export function loadActiveConversationId() {
  if (typeof window === 'undefined') return null;
  try {
    const id = window.sessionStorage.getItem(ACTIVE_CONVERSATION_KEY);
    return id && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveConversationId(conversationId) {
  if (typeof window === 'undefined') return;
  try {
    if (conversationId) {
      window.sessionStorage.setItem(ACTIVE_CONVERSATION_KEY, conversationId);
    } else {
      window.sessionStorage.removeItem(ACTIVE_CONVERSATION_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function upsertConversationMessage({
  conversations,
  conversationId,
  role,
  content,
  firstQuestionTitle,
}) {
  const now = new Date().toISOString();
  const message = {
    id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role,
    content,
    createdAt: now,
  };

  const existingIndex = conversations.findIndex(
    (c) => c.conversationId === conversationId
  );

  let updatedList;
  if (existingIndex === -1) {
    const newConversation = {
      conversationId,
      title: generateConversationTitle(firstQuestionTitle || content),
      createdAt: now,
      updatedAt: now,
      messages: [message],
    };
    updatedList = [newConversation, ...conversations];
  } else {
    const existing = conversations[existingIndex];
    const updatedConversation = {
      ...existing,
      updatedAt: now,
      messages: [...existing.messages, message],
    };
    updatedList = [
      updatedConversation,
      ...conversations.filter((c) => c.conversationId !== conversationId),
    ];
  }

  const bounded = updatedList.slice(0, MAX_CONVERSATIONS);
  saveConversations(bounded);
  return bounded;
}
