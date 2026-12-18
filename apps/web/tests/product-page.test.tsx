import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import {
  fetchAdminProduct,
  updateAdminProduct,
  type AdminProduct,
} from '../src/api/product';
import App from '../src/app';

const session = vi.hoisted(
  () =>
    ({
      status: 'authenticated',
      user: {
        id: 'admin',
        name: 'Admin',
        email: 'admin@example.test',
        role: 'admin',
      },
      notice: null,
    }) as SessionSnapshot,
);

const initialProduct: AdminProduct = {
  id: 'prod-1',
  slug: 'gurame-segar',
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 45000,
  rata_ikan_per_kg: 2.5,
  minimal_pemesanan_kg: 1,
  batas_stok_menipis_kg: 10,
  saldo_kg: 26.9,
  saldo_ekor: 73,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  aktif: true,
  tanggal_update: '2026-11-24',
  sumber_data: 'sistem',
  ref_sumber: '',
  diperbarui_pada: '2026-11-24T19:00:00+07:00',
};

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
  updateAdminProduct: vi.fn(),
}));

function openProductPage() {
  window.history.replaceState(null, '', '/dashboard/product');
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
});

describe('AdminLayout & ProductSettingsPage', () => {
  it('loads product settings, shows header stock pill, and updates live previews', async () => {
    openProductPage();
    expect(
      await screen.findByRole('heading', { name: 'Produk & toko' }),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Stok siap jual 26,90 kg • 73 ekor'),
    ).toBeInTheDocument();
    expect(screen.getByText('Rp 45.000 / kg')).toBeInTheDocument();
    expect(screen.getByText(/Rp 135\.000/)).toBeInTheDocument();

    const user = userEvent.setup();
    const priceInput = screen.getByLabelText('Harga per Kilogram');
    await user.clear(priceInput);
    await user.type(priceInput, '50000');

    expect(screen.getByText('Rp 50.000 / kg')).toBeInTheDocument();
    expect(screen.getByText(/Rp 150\.000/)).toBeInTheDocument();

    const waLink = screen.getByRole('link', { name: /Tes Buka Link WA/i });
    expect(waLink).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/6281234567890?text='),
    );
  });

  it('validates invalid fields before submitting and saves valid changes', async () => {
    vi.mocked(updateAdminProduct).mockResolvedValue({
      produk: {
        ...initialProduct,
        harga_per_kg_rp: 52000,
        nomor_whatsapp: '6281999888777',
      },
      message: 'Pengaturan produk dan toko berhasil disimpan.',
    });

    openProductPage();
    const user = userEvent.setup();
    const nameInput = await screen.findByLabelText('Nama Produk');
    await user.clear(nameInput);
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(screen.getByText('Nama produk wajib diisi.')).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.type(nameInput, 'Ikan Gurame Segar');
    const priceInput = screen.getByLabelText('Harga per Kilogram');
    await user.clear(priceInput);
    await user.type(priceInput, '52000');
    const waInput = screen.getByLabelText('Nomor WhatsApp Tujuan');
    await user.clear(waInput);
    await user.type(waInput, '081999888777');

    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(updateAdminProduct).toHaveBeenCalledOnce());
    expect(updateAdminProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        nama_produk: 'Ikan Gurame Segar',
        harga_per_kg_rp: 52000,
        nomor_whatsapp: '081999888777',
        url_foto: null,
      }),
    );
    expect(screen.getByLabelText('Nomor WhatsApp Tujuan')).toHaveValue(
      '6281999888777',
    );
  });

  it('displays Indonesian comma decimals, converts dot input to comma on submit, and validates precision', async () => {
    vi.mocked(updateAdminProduct).mockResolvedValue({
      produk: { ...initialProduct, rata_ikan_per_kg: 2.75 },
      message: 'Pengaturan produk dan toko berhasil disimpan.',
    });

    openProductPage();
    const user = userEvent.setup();
    const avgFishInput = await screen.findByLabelText('Rata-rata Ikan per Kg');
    const minOrderInput = screen.getByLabelText('Minimal Pemesanan');
    const thresholdInput = screen.getByLabelText('Batas Stok Menipis');

    expect(avgFishInput).toHaveValue('2,50');
    expect(minOrderInput).toHaveValue('1,00');
    expect(thresholdInput).toHaveValue('10,00');

    await user.clear(thresholdInput);
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(
      screen.getByText('Batas stok menipis minimal 0 kg.'),
    ).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.type(thresholdInput, '10');
    await user.clear(avgFishInput);
    await user.type(avgFishInput, '2.755');
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(avgFishInput).toHaveValue('2,755');
    expect(
      screen.getByText(
        'Rata-rata ikan per kg maksimal 2 angka di belakang koma.',
      ),
    ).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.clear(avgFishInput);
    await user.type(avgFishInput, '2.75');
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(updateAdminProduct).toHaveBeenCalledOnce());
    expect(avgFishInput).toHaveValue('2,75');
    expect(updateAdminProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        rata_ikan_per_kg: 2.75,
        batas_stok_menipis_kg: 10,
      }),
    );
  });

  it('retries failed product load and surfaces API save errors', async () => {
    vi.mocked(fetchAdminProduct)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce(initialProduct);
    vi.mocked(updateAdminProduct).mockRejectedValueOnce(
      new AxiosError('HTTP error', undefined, undefined, undefined, {
        status: 400,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Periksa kembali data yang Anda masukkan.',
            details: [
              {
                path: 'body.nomor_whatsapp',
                message: 'Nomor WhatsApp tidak valid.',
              },
            ],
          },
        },
      }),
    );

    openProductPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Coba lagi' }));

    expect(
      await screen.findByRole('heading', { name: 'Produk & toko' }),
    ).toBeInTheDocument();

    const imageInput = screen.getByLabelText(/URL Foto Produk/);
    await user.type(imageInput, 'not-a-url');
    const previewImg = screen.getByAltText('Pratinjau foto Ikan Gurame Segar');
    expect(previewImg.getAttribute('src')).not.toBe('not-a-url');
    await user.click(
      screen.getByRole('button', { name: 'Gunakan foto bawaan' }),
    );
    expect(imageInput).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));
    expect(
      await screen.findByText('Nomor WhatsApp tidak valid.'),
    ).toBeInTheDocument();
  });

  it('synchronizes ThemeToggle controls and opens mobile Aksi Cepat sheet', async () => {
    openProductPage();
    await screen.findByRole('heading', { name: 'Produk & toko' });

    const user = userEvent.setup();
    const toggles = screen.getAllByRole('button', { name: 'Mode gelap' });
    expect(toggles).toHaveLength(2);
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'false');
    expect(toggles[1]).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggles[0]!);
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true');
    expect(toggles[1]).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Aksi Cepat' }));
    expect(
      screen.getByText('Pilih tindakan cepat untuk pengelolaan kolam & toko.'),
    ).toBeInTheDocument();
  });

  it('shows Data contoh badge and notice when product sumber_data is sintetis', async () => {
    const first = openProductPage();
    await screen.findByRole('heading', { name: 'Produk & toko' });
    expect(screen.queryByText('Data contoh')).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...initialProduct,
      sumber_data: 'sintetis',
    });
    openProductPage();
    expect(await screen.findByText('Data contoh')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Pengaturan produk dan nomor WhatsApp saat ini menggunakan data contoh/i,
      ),
    ).toBeInTheDocument();
  });
});
