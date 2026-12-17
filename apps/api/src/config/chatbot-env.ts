import Joi from 'joi';

/** Public AI chatbot service built by the Gen AI (AE) team. */
export const DEFAULT_CHATBOT_API_URL = 'https://chatbot-api.pathwayapp.tech';
export const DEFAULT_CHATBOT_TIMEOUT_MS = 25_000;

export interface ChatbotEnvironment {
  CHATBOT_API_URL: string;
  CHATBOT_TIMEOUT_MS: number;
}

const chatbotEnvironmentSchema = Joi.object<ChatbotEnvironment>({
  CHATBOT_API_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .custom((value: string, helpers) => {
      const url = new URL(value);
      if (url.search || url.hash) {
        return helpers.error('any.invalid');
      }
      return value.replace(/\/+$/, '');
    })
    .empty('')
    .default(DEFAULT_CHATBOT_API_URL),
  CHATBOT_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(120_000)
    .empty('')
    .default(DEFAULT_CHATBOT_TIMEOUT_MS),
}).unknown(true);

export function parseChatbotEnvironment(
  input: NodeJS.ProcessEnv,
): ChatbotEnvironment {
  const { error, value } = chatbotEnvironmentSchema.validate(input, {
    abortEarly: false,
  });
  if (error) {
    const fields = error.details
      .map((detail) => detail.path.join('.'))
      .join(', ');
    throw new Error(
      `Invalid chatbot configuration: ${fields}. CHATBOT_API_URL must be an HTTP(S) base URL without query or hash; CHATBOT_TIMEOUT_MS must be 1000–120000.`,
    );
  }
  return {
    CHATBOT_API_URL: value.CHATBOT_API_URL,
    CHATBOT_TIMEOUT_MS: value.CHATBOT_TIMEOUT_MS,
  };
}
