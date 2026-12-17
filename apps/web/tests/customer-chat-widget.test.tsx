import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendChatMessage, type ChatReply } from '../src/api/chat';
import { CustomerChatWidget } from '../src/components/customer-chat-widget';
import { CHAT_STORAGE_KEY } from '../src/lib/customer-chat';

vi.mock('../src/api/chat', () => ({ sendChatMessage: vi.fn() }));

const orderReply: ChatReply = {
  balasan: 'Siap! Lanjutkan pesanan lewat WhatsApp ya.',
  intent: 'pemesanan',
  arahkan_whatsapp: true,
  url_whatsapp: 'https://wa.me/6281234567890?text=Halo%20Mang%20Ujang',
  dibuat_pada: '2026-12-17T21:30:00+07:00',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function serviceUnavailable() {
  return new AxiosError(
    'Service Unavailable',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status: 503,
      statusText: 'Service Unavailable',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        error: {
          code: 'CHATBOT_UNAVAILABLE',
          message:
            'Asisten sedang tidak bisa dihubungi. Silakan coba lagi sebentar atau tanya langsung lewat WhatsApp.',
        },
      },
    },
  );
}

async function openChat() {
  const user = userEvent.setup();
  render(<CustomerChatWidget />);
  await user.click(screen.getByRole('button', { name: 'Buka asisten chat' }));
  const dialog = screen.getByRole('dialog', { name: 'Asisten Usaha Gurame' });
  return { user, dialog };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe('CustomerChatWidget', () => {
  it('stays a single launcher button until opened, then focuses the message box', async () => {
    render(<CustomerChatWidget />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
    const launcher = screen.getByRole('button', { name: 'Buka asisten chat' });
    expect(launcher).toHaveAttribute('aria-expanded', 'false');

    await userEvent.setup().click(launcher);

    const dialog = screen.getByRole('dialog', { name: 'Asisten Usaha Gurame' });
    expect(
      within(dialog).getByText(/Mau tanya harga, stok, atau cara pesan/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Harga per kg berapa?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText('Tulis pesan untuk asisten'),
    ).toHaveFocus();
    expect(
      screen.getByRole('button', { name: 'Tutup asisten chat' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('sends the message through our API, shows typing, then the answer with a WhatsApp link', async () => {
    const pending = deferred<ChatReply>();
    vi.mocked(sendChatMessage).mockReturnValue(pending.promise);
    const { user, dialog } = await openChat();

    await user.type(
      within(dialog).getByLabelText('Tulis pesan untuk asisten'),
      '  Saya mau pesan 3 kg{Enter}',
    );

    expect(sendChatMessage).toHaveBeenCalledTimes(1);
    const [payload, signal] = vi.mocked(sendChatMessage).mock.calls[0] ?? [];
    expect(payload?.pesan).toBe('Saya mau pesan 3 kg');
    expect(payload?.id_sesi).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(signal).toBeInstanceOf(AbortSignal);

    const log = within(dialog).getByRole('log');
    expect(within(log).getByText('Saya mau pesan 3 kg')).toBeInTheDocument();
    expect(
      within(log).getByText('Asisten sedang mengetik…'),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Harga per kg berapa?' }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByLabelText('Tulis pesan untuk asisten'),
    ).toHaveValue('');

    pending.resolve(orderReply);

    expect(
      await within(log).findByText(
        'Siap! Lanjutkan pesanan lewat WhatsApp ya.',
      ),
    ).toBeInTheDocument();
    expect(
      within(log).queryByText('Asisten sedang mengetik…'),
    ).not.toBeInTheDocument();
    const whatsapp = within(log).getByRole('link', {
      name: 'Lanjut ke WhatsApp',
    });
    expect(whatsapp).toHaveAttribute('href', orderReply.url_whatsapp);
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('sends a suggestion with one tap and never renders a non-WhatsApp link', async () => {
    vi.mocked(sendChatMessage).mockResolvedValue({
      ...orderReply,
      balasan: 'Harga saat ini Rp47.500 per kg.',
      url_whatsapp: 'https://evil.example/phish',
    });
    const { user, dialog } = await openChat();

    await user.click(
      within(dialog).getByRole('button', { name: 'Harga per kg berapa?' }),
    );

    expect(
      await within(dialog).findByText('Harga saat ini Rp47.500 per kg.'),
    ).toBeInTheDocument();
    expect(vi.mocked(sendChatMessage).mock.calls[0]?.[0].pesan).toBe(
      'Harga per kg berapa?',
    );
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the server error with a resend button that retries the same message', async () => {
    vi.mocked(sendChatMessage)
      .mockRejectedValueOnce(serviceUnavailable())
      .mockResolvedValueOnce({
        ...orderReply,
        balasan: 'Halo juga!',
        arahkan_whatsapp: false,
        url_whatsapp: null,
      });
    const { user, dialog } = await openChat();

    await user.type(
      within(dialog).getByLabelText('Tulis pesan untuk asisten'),
      'Halo{Enter}',
    );

    expect(
      await within(dialog).findByText(/Asisten sedang tidak bisa dihubungi/),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Kirim ulang' }),
    );

    expect(await within(dialog).findByText('Halo juga!')).toBeInTheDocument();
    expect(
      within(dialog).queryByText(/Asisten sedang tidak bisa dihubungi/),
    ).not.toBeInTheDocument();
    expect(within(dialog).getAllByText('Halo')).toHaveLength(1);
    expect(vi.mocked(sendChatMessage).mock.calls[1]?.[0].pesan).toBe('Halo');
  });

  it('keeps the conversation for this tab, and starts fresh on reset', async () => {
    vi.mocked(sendChatMessage).mockResolvedValue({
      ...orderReply,
      balasan: 'Stok masih ada.',
      url_whatsapp: null,
    });
    const first = await openChat();
    await first.user.type(
      within(first.dialog).getByLabelText('Tulis pesan untuk asisten'),
      'Stok ada?{Enter}',
    );
    await within(first.dialog).findByText('Stok masih ada.');
    const firstSession = vi.mocked(sendChatMessage).mock.calls[0]?.[0].id_sesi;

    const stored = JSON.parse(
      window.sessionStorage.getItem(CHAT_STORAGE_KEY) ?? '{}',
    ) as { sessionId?: string; entries?: unknown[] };
    expect(stored.sessionId).toBe(firstSession);
    expect(stored.entries).toHaveLength(2);

    await first.user.click(
      within(first.dialog).getByRole('button', { name: 'Tutup panel chat' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Buka asisten chat' }),
    ).toHaveFocus();
  });

  it('closes with Escape and restores focus to the launcher; reset clears the history', async () => {
    window.sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({
        sessionId: 'sesi-lama-12345678',
        entries: [
          {
            id: 'u1',
            role: 'user',
            text: 'Pesan lama',
            at: orderReply.dibuat_pada,
          },
        ],
      }),
    );
    const { user, dialog } = await openChat();
    expect(within(dialog).getByText('Pesan lama')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: 'Mulai percakapan baru' }),
    );
    expect(within(dialog).queryByText('Pesan lama')).not.toBeInTheDocument();
    const stored = JSON.parse(
      window.sessionStorage.getItem(CHAT_STORAGE_KEY) ?? '{}',
    ) as { sessionId?: string };
    expect(stored.sessionId).not.toBe('sesi-lama-12345678');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Buka asisten chat' }),
    ).toHaveFocus();
  });
});
