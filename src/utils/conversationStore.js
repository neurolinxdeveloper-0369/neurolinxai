const LEGACY_SHARED_KEY = 'neurolinx_conversations';
const LEGACY_ACTIVE_KEY = 'neurolinx_active_conversation_id';
const CONVERSATIONS_PREFIX = 'neurolinx_conversations_';
const ACTIVE_CONVERSATION_PREFIX = 'neurolinx_active_conversation_';
const MAX_CONVERSATIONS = 50;
const MAX_TITLE_LENGTH = 46;

function sanitizeRegistrationId(registrationId) {
  const id = String(registrationId || '').trim();
  return id || null;
}

export function getConversationsStorageKey(registrationId) {
  const id = sanitizeRegistrationId(registrationId);
  return id ? `${CONVERSATIONS_PREFIX}${id}` : null;
}

export function getActiveConversationStorageKey(registrationId) {
  const id = sanitizeRegistrationId(registrationId);
  return id ? `${ACTIVE_CONVERSATION_PREFIX}${id}` : null;
}

/**
 * Quarantine/remove any legacy shared conversation key so mixed visitor data
 * from older versions is never exposed to any visitor.
 */
export function cleanupLegacySharedConversations() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_SHARED_KEY);
    window.sessionStorage.removeItem(LEGACY_ACTIVE_KEY);
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}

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

export function loadConversations(registrationId) {
  cleanupLegacySharedConversations();
  if (typeof window === 'undefined') return [];

  const storageKey = getConversationsStorageKey(registrationId);
  if (!storageKey) return [];

  try {
    const raw = window.localStorage.getItem(storageKey);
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
      .sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      )
      .slice(0, MAX_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function saveConversations(registrationId, conversations) {
  if (typeof window === 'undefined') return;
  const storageKey = getConversationsStorageKey(registrationId);
  if (!storageKey) return;

  try {
    const trimmed = [...conversations]
      .sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      )
      .slice(0, MAX_CONVERSATIONS);
    window.localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or access errors in restricted environments.
  }
}

export function loadActiveConversationId(registrationId) {
  if (typeof window === 'undefined') return null;
  const activeKey = getActiveConversationStorageKey(registrationId);
  if (!activeKey) return null;

  try {
    const id = window.sessionStorage.getItem(activeKey);
    return id && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveConversationId(registrationId, conversationId) {
  if (typeof window === 'undefined') return;
  const activeKey = getActiveConversationStorageKey(registrationId);
  if (!activeKey) return;

  try {
    if (conversationId) {
      window.sessionStorage.setItem(activeKey, conversationId);
    } else {
      window.sessionStorage.removeItem(activeKey);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function upsertConversationMessage({
  registrationId,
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
  saveConversations(registrationId, bounded);
  return bounded;
}
