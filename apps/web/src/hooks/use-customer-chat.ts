import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { sendChatMessage } from '../api/chat';
import { describeApiError } from '../api/error';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  createChatId,
  readStoredChat,
  writeStoredChat,
  type ChatEntry,
  type StoredChat,
} from '../lib/customer-chat';

function createInitialChat(): StoredChat {
  return readStoredChat() ?? { sessionId: createChatId(), entries: [] };
}

export function useCustomerChat() {
  const [chat, setChat] = useState<StoredChat>(createInitialChat);
  const [pending, setPending] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    writeStoredChat(chat);
  }, [chat]);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const send = useCallback(
    async (raw: string): Promise<boolean> => {
      const text = raw.trim().slice(0, CHAT_MAX_MESSAGE_LENGTH);
      if (!text || controllerRef.current) return false;

      const userEntry: ChatEntry = {
        id: createChatId(),
        role: 'user',
        text,
        at: new Date().toISOString(),
      };
      setChat((current) => ({
        ...current,
        entries: [...current.entries, userEntry],
      }));

      const controller = new AbortController();
      controllerRef.current = controller;
      setPending(true);
      try {
        const reply = await sendChatMessage(
          { id_sesi: chat.sessionId, pesan: text },
          controller.signal,
        );
        if (controller.signal.aborted) return true;
        setChat((current) => ({
          ...current,
          entries: [
            ...current.entries,
            {
              id: createChatId(),
              role: 'bot',
              text: reply.balasan,
              at: reply.dibuat_pada || new Date().toISOString(),
              whatsappUrl: reply.url_whatsapp,
            },
          ],
        }));
      } catch (error) {
        if (controller.signal.aborted || axios.isCancel(error)) return true;
        setChat((current) => ({
          ...current,
          entries: [
            ...current.entries,
            {
              id: createChatId(),
              role: 'error',
              text: describeApiError(error).message,
              at: new Date().toISOString(),
              retryText: text,
              userEntryId: userEntry.id,
            },
          ],
        }));
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setPending(false);
        }
      }
      return true;
    },
    [chat.sessionId],
  );

  const retry = useCallback(
    (entry: Extract<ChatEntry, { role: 'error' }>) => {
      if (controllerRef.current) return;
      setChat((current) => ({
        ...current,
        entries: current.entries.filter(
          (item) => item.id !== entry.id && item.id !== entry.userEntryId,
        ),
      }));
      void send(entry.retryText);
    },
    [send],
  );

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPending(false);
    setChat({ sessionId: createChatId(), entries: [] });
  }, []);

  return { entries: chat.entries, pending, send, retry, reset };
}
