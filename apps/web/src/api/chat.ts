import { apiClient } from './client';

export interface ChatReply {
  balasan: string;
  intent: string;
  arahkan_whatsapp: boolean;
  url_whatsapp: string | null;
  dibuat_pada: string;
}

export interface SendChatPayload {
  id_sesi: string;
  pesan: string;
}

/**
 * Sends a customer message to our own API. The API forwards it to the Gen AI
 * team's service and stores the exchange; the browser never calls the AI
 * service directly.
 */
export async function sendChatMessage(
  payload: SendChatPayload,
  signal?: AbortSignal,
): Promise<ChatReply> {
  const response = await apiClient.post<{ data: ChatReply }>(
    '/chat',
    payload,
    signal ? { signal } : undefined,
  );
  return response.data.data;
}
