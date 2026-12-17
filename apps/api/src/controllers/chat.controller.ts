import type { RequestHandler } from 'express';
import type { ChatService } from '../services/chat.service.js';
import type { SendChatInput } from '../validation/chat.js';

export function createChatController(service: ChatService) {
  const send: RequestHandler = async (_req, res) => {
    const payload = res.locals.validated.body as SendChatInput;
    const balasan = await service.sendMessage(payload);
    res.json({ data: balasan });
  };

  return { send };
}
