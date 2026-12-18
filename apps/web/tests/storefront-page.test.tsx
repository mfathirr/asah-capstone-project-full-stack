import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPublicProduct, type PublicProduct } from '../src/api/product';
import App from '../src/app';

vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchPublicProduct: vi.fn(),
}));

const baseProduct: PublicProduct = {
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 45000,
  rata_ikan_per_kg: 2.5,
  minimal_pemesanan_kg: 1,
  saldo_kg: 26.9,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  tanggal_update: '2026-11-24',
  sumber_data: 'sistem',
  ref_sumber: '',
};

function openStorefront(product: Partial<PublicProduct> = {}) {
  vi.mocked(fetchPublicProduct).mockResolvedValue({
    ...baseProduct,
    ...product,
  });
  window.history.replaceState(null, '', '/');
  return render(<App />);
}

function getWhatsappLink(name: RegExp) {
  const link = screen.getByRole('link', { name });
  const href = link.getAttribute('href') ?? '';
  const url = new URL(href);
  return { link, href, url, text: url.searchParams.get('text') };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

afterEach(() => {
  Reflect.deleteProperty(document, 'visibilityState');
  document.getElementById('storefront-initial-data')?.remove();
});

describe('StorefrontPage', () => {
  it('shows the product hero, live stock, and store info footer at /', async () => {
    openStorefront();
    expect(screen.getByRole('status')).toHaveTextContent('Memuat info produk');

    expect(
      await screen.findByRole('heading', { name: 'Ikan Gurame Segar' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Stok tersedia: 26,90 kg')).toBeInTheDocument();
    expect(screen.getByText('~2,5 ekor/kg')).toBeInTheDocument();
    expect(screen.getByText('/ kg').parentElement).toHaveTextContent(
      'Rp 45.000/ kg',
    );
    expect(
      screen.getByText('Gurame konsumsi dari kolam sendiri'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Foto Ikan Gurame Segar' }),
    ).toHaveAttribute('src');

    const footer = screen.getByRole('contentinfo');
    expect(
      within(footer).getByText('Kabupaten Jombang, Jawa Timur'),
    ).toBeInTheDocument();
    expect(
      within(footer).getByText('Senin–Minggu, 07.00–17.00 WIB'),
    ).toBeInTheDocument();
    expect(
      within(footer).queryByRole('link', { name: /Masuk Admin/i }),
    ).not.toBeInTheDocument();
    expect(fetchPublicProduct).toHaveBeenCalledTimes(1);
  });

  it('calculates the Rupiah total and fish estimate live as the customer types kg', async () => {
    openStorefront();
    const weightInput = await screen.findByLabelText('Berat yang diinginkan');
    expect(weightInput).toHaveValue('1');
    expect(screen.getByText('Rp 45.000', { selector: 'span' })).toBeVisible();
    expect(screen.getByText('~2–4 ekor')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.clear(weightInput);
    await user.type(weightInput, '3');
    expect(screen.getByText('Rp 135.000')).toBeInTheDocument();
    expect(screen.getByText('~7–9 ekor')).toBeInTheDocument();

    await user.clear(weightInput);
    await user.type(weightInput, '2,5');
    expect(screen.getByText('Rp 112.500')).toBeInTheDocument();
    expect(screen.getByText('~5–7 ekor')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '5 kg' }));
    expect(weightInput).toHaveValue('5');
    expect(screen.getByRole('button', { name: '5 kg' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Rp 225.000')).toBeInTheDocument();
  });

  it('builds a URL-encoded wa.me order message for each pickup method', async () => {
    openStorefront();
    const user = userEvent.setup();
    const weightInput = await screen.findByLabelText('Berat yang diinginkan');
    await user.clear(weightInput);
    await user.type(weightInput, '3');

    const cases = [
      {
        radio: /^Ambil di Lokasi/,
        label: 'Ambil di Lokasi',
      },
      {
        radio: /^COD \(Bayar saat Terima\)/,
        label: 'COD (Bayar di Tempat)',
      },
      {
        radio: /^Diantar \/ Kurir/,
        label: 'Diantar / Kurir',
      },
    ];

    for (const { radio, label } of cases) {
      await user.click(screen.getByRole('radio', { name: radio }));
      const expected = [
        'Halo Admin, saya ingin memesan *Ikan Gurame Segar*.',
        '',
        '• Berat pesanan: 3.00 kg (estimasi ~7–9 ekor)',
        '• Estimasi harga: Rp 135.000 (Rp 45.000/kg)',
        `• Metode pengambilan: ${label}`,
        '',
        'Mohon info ketersediaan dan total akhirnya setelah ditimbang ya. Terima kasih!',
      ].join('\n');
      const { link, href, url, text } = getWhatsappLink(
        /Pesan Sekarang via WhatsApp/,
      );
      expect(url.origin).toBe('https://wa.me');
      expect(url.pathname).toBe('/6281234567890');
      expect(text).toBe(expected);
      expect(href).toContain(`?text=${encodeURIComponent(expected)}`);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }

    await user.type(screen.getByLabelText(/Nama Anda/), 'Budi');
    expect(getWhatsappLink(/Pesan Sekarang via WhatsApp/).text).toContain(
      '• Metode pengambilan: Diantar / Kurir\n• Nama pemesan: Budi\n',
    );
  });

  it('validates the minimum order and decimal precision before enabling the CTA', async () => {
    openStorefront({ minimal_pemesanan_kg: 2 });
    const weightInput = await screen.findByLabelText('Berat yang diinginkan');
    expect(weightInput).toHaveValue('2');
    expect(screen.getByRole('button', { name: '1 kg' })).toBeDisabled();

    const user = userEvent.setup();
    await user.clear(weightInput);
    await user.type(weightInput, '1,5');
    expect(screen.getByText('Minimal pemesanan 2,00 kg.')).toBeInTheDocument();
    expect(weightInput).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByRole('button', { name: /Pesan Sekarang via WhatsApp/ }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('link', { name: /Pesan Sekarang via WhatsApp/ }),
    ).not.toBeInTheDocument();

    await user.clear(weightInput);
    await user.type(weightInput, '2,255');
    expect(
      screen.getByText('Gunakan maksimal 2 angka di belakang koma.'),
    ).toBeInTheDocument();

    await user.clear(weightInput);
    expect(
      screen.getByText('Masukkan berat pesanan dalam kg.'),
    ).toBeInTheDocument();

    await user.type(weightInput, '4');
    expect(weightInput).not.toHaveAttribute('aria-invalid');
    expect(
      screen.getByRole('link', { name: /Pesan Sekarang via WhatsApp/ }),
    ).toBeInTheDocument();
  });

  it('warns when the order exceeds ready stock and lets the customer cap it', async () => {
    openStorefront({ saldo_kg: 4.5 });
    const user = userEvent.setup();
    const weightInput = await screen.findByLabelText('Berat yang diinginkan');
    await user.clear(weightInput);
    await user.type(weightInput, '10');

    expect(
      screen.getByText(/Stok siap jual saat ini 4,50 kg/),
    ).toBeInTheDocument();
    expect(getWhatsappLink(/Pesan Sekarang via WhatsApp/).text).toContain(
      'Pesanan saya melebihi stok siap jual di website (4.50 kg). Apakah bisa dipenuhi?',
    );

    await user.click(
      screen.getByRole('button', { name: 'Sesuaikan ke 4,50 kg' }),
    );
    expect(weightInput).toHaveValue('4,5');
    expect(screen.getByText('Rp 202.500')).toBeInTheDocument();
    expect(screen.getByText('~10–12 ekor')).toBeInTheDocument();
    expect(
      screen.queryByText(/Stok siap jual saat ini/),
    ).not.toBeInTheDocument();
    expect(getWhatsappLink(/Pesan Sekarang via WhatsApp/).text).not.toContain(
      'melebihi stok',
    );
  });

  it('switches to a stock inquiry CTA when ready stock is zero', async () => {
    openStorefront({ saldo_kg: 0 });
    expect(await screen.findByText('Stok sedang kosong')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nama Anda/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('radio', { name: /^Ambil di Lokasi/ }),
    ).not.toBeInTheDocument();

    expect(getWhatsappLink(/Tanya Ketersediaan Stok via WhatsApp/).text).toBe(
      'Halo Admin, saya melihat stok *Ikan Gurame Segar* di website sedang habis. Kapan stok siap jual tersedia kembali untuk pesanan sekitar 1.00 kg? Terima kasih!',
    );

    const user = userEvent.setup();
    const weightInput = screen.getByLabelText('Berat yang diinginkan');
    await user.clear(weightInput);
    await user.type(weightInput, '3');
    expect(
      getWhatsappLink(/Tanya Ketersediaan Stok via WhatsApp/).text,
    ).toContain('untuk pesanan sekitar 3.00 kg?');

    await user.clear(weightInput);
    expect(getWhatsappLink(/Tanya Ketersediaan Stok via WhatsApp/).text).toBe(
      'Halo Admin, saya melihat stok *Ikan Gurame Segar* di website sedang habis. Kapan stok siap jual tersedia kembali? Terima kasih!',
    );
  });

  it('shows the API error and recovers after retrying', async () => {
    vi.mocked(fetchPublicProduct)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce(baseProduct);
    window.history.replaceState(null, '', '/');
    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tidak dapat terhubung ke server',
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(
      await screen.findByRole('heading', { name: 'Ikan Gurame Segar' }),
    ).toBeInTheDocument();
    expect(fetchPublicProduct).toHaveBeenCalledTimes(2);
  });

  it('refreshes live stock when the customer returns to the tab', async () => {
    openStorefront({ saldo_kg: 0 });
    expect(await screen.findByText('Stok sedang kosong')).toBeInTheDocument();

    vi.mocked(fetchPublicProduct).mockResolvedValue({
      ...baseProduct,
      saldo_kg: 30,
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() =>
      expect(screen.getByText('Stok tersedia: 30,00 kg')).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('link', { name: /Pesan Sekarang via WhatsApp/ }),
    ).toBeInTheDocument();

    const jsonLd = document.getElementById('storefront-jsonld')?.textContent;
    expect(jsonLd).toContain('"availability":"https://schema.org/InStock"');
  });

  it('syncs document SEO metadata, JSON-LD, and renders GEO/FAQ sections', async () => {
    openStorefront();

    expect(
      await screen.findByRole('heading', {
        name: 'Keunggulan Gurame Segar dari Kolam Sendiri',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /Area Pengambilan & Pengiriman Lokal/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Pertanyaan yang Sering Diajukan (FAQ)',
      }),
    ).toBeInTheDocument();

    expect(document.title).toBe(
      'Ikan Gurame Segar Jombang — Rp 45.000/kg | Usaha Gurame',
    );
    expect(
      document
        .querySelector('meta[name="description"]')
        ?.getAttribute('content'),
    ).toContain('Rp 45.000/kg');
    expect(
      document.querySelector('meta[name="robots"]')?.getAttribute('content'),
    ).toBe('index, follow');
    expect(
      document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    ).toBe(`${window.location.origin}/`);
    expect(
      document
        .querySelector('meta[property="og:image"]')
        ?.getAttribute('content'),
    ).toBe(`${window.location.origin}/og-gurame.jpg`);

    const jsonLdScript = document.getElementById('storefront-jsonld');
    expect(jsonLdScript).not.toBeNull();
    const parsed = JSON.parse(jsonLdScript!.textContent ?? '{}');
    expect(parsed['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'Product',
          name: 'Ikan Gurame Segar',
          offers: expect.objectContaining({
            price: 45000,
            priceCurrency: 'IDR',
            availability: 'https://schema.org/InStock',
          }),
        }),
        expect.objectContaining({
          '@type': 'FAQPage',
        }),
      ]),
    );
  });

  it('hydrates immediately from #storefront-initial-data without a loading flash', () => {
    const script = document.createElement('script');
    script.id = 'storefront-initial-data';
    script.type = 'application/json';
    script.textContent = JSON.stringify(baseProduct);
    document.head.appendChild(script);

    window.history.replaceState(null, '', '/');
    render(<App />);

    expect(
      screen.queryByRole('status', { name: /Memuat/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Ikan Gurame Segar' }),
    ).toBeInTheDocument();
    expect(fetchPublicProduct).not.toHaveBeenCalled();
  });

  it('shows Data contoh notice and disables live WhatsApp CTA when product sumber_data is sintetis', async () => {
    openStorefront({ sumber_data: 'sintetis' });

    expect(
      await screen.findByText(
        /Informasi harga, stok, dan kontak toko pada halaman ini masih berupa data contoh/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Data contoh')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Pesan Sekarang via WhatsApp/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Pesan Sekarang via WhatsApp/ }),
    ).toBeDisabled();
  });
});
