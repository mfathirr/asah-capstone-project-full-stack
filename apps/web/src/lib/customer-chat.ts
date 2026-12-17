export const CHAT_MAX_MESSAGE_LENGTH = 1000;
export const CHAT_MAX_STORED_ENTRIES = 50;
export const CHAT_STORAGE_KEY = 'usaha-gurame:customer-chat';

export const CHAT_SUGGESTIONS = [
  'Harga per kg berapa?',
  'Stok hari ini masih ada?',
  'Bisa COD atau diantar?',
] as const;

export type ChatEntry =
  | { id: string; role: 'user'; text: string; at: string }
  | {
      id: string;
      role: 'bot';
      text: string;
      at: string;
      whatsappUrl: string | null;
    }
  | {
      id: string;
      role: 'error';
      text: string;
      at: string;
      retryText: string;
      userEntryId: string;
    };

export interface StoredChat {
  sessionId: string;
  entries: ChatEntry[];
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const WHATSAPP_HOSTS = new Set(['wa.me', 'api.whatsapp.com']);

const TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

export function createChatId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function isSafeWhatsappUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && WHATSAPP_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export function formatChatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : TIME_FORMATTER.format(date);
}

function isChatEntry(value: unknown): value is ChatEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  if (
    typeof entry.id !== 'string' ||
    typeof entry.text !== 'string' ||
    typeof entry.at !== 'string'
  ) {
    return false;
  }
  if (entry.role === 'user') return true;
  if (entry.role === 'bot') {
    return entry.whatsappUrl === null || typeof entry.whatsappUrl === 'string';
  }
  return (
    entry.role === 'error' &&
    typeof entry.retryText === 'string' &&
    typeof entry.userEntryId === 'string'
  );
}

export function readStoredChat(): StoredChat | null {
  try {
    const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.sessionId !== 'string' ||
      !SESSION_ID_PATTERN.test(candidate.sessionId) ||
      !Array.isArray(candidate.entries)
    ) {
      return null;
    }
    return {
      sessionId: candidate.sessionId,
      entries: candidate.entries
        .filter(isChatEntry)
        .slice(-CHAT_MAX_STORED_ENTRIES),
    };
  } catch {
    return null;
  }
}

export function writeStoredChat(chat: StoredChat): void {
  try {
    window.sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({
        sessionId: chat.sessionId,
        entries: chat.entries.slice(-CHAT_MAX_STORED_ENTRIES),
      }),
    );
  } catch {
    // Storage can be unavailable (private mode, quota); the chat still works.
  }
}
