import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHATBOT_API_URL,
  DEFAULT_CHATBOT_TIMEOUT_MS,
  parseChatbotEnvironment,
} from '../src/config/chatbot-env.js';

describe('chatbot environment configuration', () => {
  it("defaults to the Gen AI team's service and a 25 s timeout", () => {
    expect(
      parseChatbotEnvironment({ CHATBOT_API_URL: '', CHATBOT_TIMEOUT_MS: '' }),
    ).toEqual({
      CHATBOT_API_URL: DEFAULT_CHATBOT_API_URL,
      CHATBOT_TIMEOUT_MS: DEFAULT_CHATBOT_TIMEOUT_MS,
    });
  });

  it('accepts an override and strips the trailing slash', () => {
    expect(
      parseChatbotEnvironment({
        CHATBOT_API_URL: 'http://localhost:8000/',
        CHATBOT_TIMEOUT_MS: '45000',
      }),
    ).toEqual({
      CHATBOT_API_URL: 'http://localhost:8000',
      CHATBOT_TIMEOUT_MS: 45000,
    });
  });

  it('rejects invalid URLs and out-of-range timeouts', () => {
    expect(() =>
      parseChatbotEnvironment({ CHATBOT_API_URL: 'ftp://chatbot.example' }),
    ).toThrow(/CHATBOT_API_URL/);
    expect(() =>
      parseChatbotEnvironment({
        CHATBOT_API_URL: 'https://chatbot.example?key=1',
      }),
    ).toThrow(/CHATBOT_API_URL/);
    expect(() => parseChatbotEnvironment({ CHATBOT_TIMEOUT_MS: '10' })).toThrow(
      /CHATBOT_TIMEOUT_MS/,
    );
  });
});
