import Joi from 'joi';
import { sharedValidationMessages } from './common.js';

export const CHAT_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const MAX_CHAT_MESSAGE_LENGTH = 1000;

export interface SendChatInput {
  id_sesi: string;
  pesan: string;
}

export const sendChatSchema = Joi.object<SendChatInput>({
  id_sesi: Joi.string()
    .pattern(CHAT_SESSION_ID_PATTERN)
    .required()
    .label('ID sesi'),
  pesan: Joi.string()
    .trim()
    .min(1)
    .max(MAX_CHAT_MESSAGE_LENGTH)
    .required()
    .label('Pesan'),
})
  .required()
  .unknown(false)
  .messages(sharedValidationMessages);
