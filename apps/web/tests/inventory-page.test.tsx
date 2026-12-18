import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import {
  fetchInventoryMovements,
  recordInventoryMovement,
  type InventoryMovement,
} from '../src/api/inventory';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import App from '../src/app';

const session = vi.hoisted(
  () =>
    ({
      status: 'authenticated',
      user: {
        id: 'admin-1',
        name: 'Pemilik',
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
  ref_sumber: 'ADMIN',
  diperbarui_pada: '2026-11-24T12:00:00+07:00',
};

const sampleMovements: InventoryMovement[] = [
  {
    id: 'mov-1',
    id_mutasi: 'MS0001',
    id_produk: 'prod-1',
    id_transaksi_ref: null,
    waktu: '2026-11-24T07:30:00+07:00',
    jenis: 'masuk',
    perubahan_kg: 30,
    perubahan_ekor: 80,
    saldo_kg: 30,
    saldo_ekor: 80,
    id_referensi: 'PN001',
    keterangan: 'Sortir Kolam Budidaya 1',
    dibuat_oleh: 'admin-1',
    admin: 'Pemilik',
    sumber_data: 'sistem',
  },
  {
    id: 'mov-2',
    id_mutasi: 'MS0002',
    id_produk: 'prod-1',
    id_transaksi_ref: null,
    waktu: '2026-11-24T08:40:00+07:00',
    jenis: 'kematian',
    perubahan_kg: -0.5,
    perubahan_ekor: -2,
    saldo_kg: 29.5,
    saldo_ekor: 78,
    id_referensi: null,
    keterangan: 'Kolam jual',
    dibuat_oleh: 'admin-1',
    admin: 'Pemilik',
    sumber_data: 'sistem',
  },
];

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  fetchInventoryMovements: vi.fn(),
  recordInventoryMovement: vi.fn(),
}));

function openInventoryPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/inventory${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchInventoryMovements).mockResolvedValue({
    mutasi_stok: sampleMovements,
    paginasi: { halaman: 1, batas: 20, total: 2, total_halaman: 1 },
  });
});

describe('InventoryPage', () => {
  it('renders hero summary cards and movement ledger with ID & reference', async () => {
    openInventoryPage();

    expect(
      await screen.findByRole('heading', { name: 'Stok siap jual' }),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Stok siap jual 26,90 kg • 73 ekor'),
    ).toBeInTheDocument();
    expect(screen.getByText('26,90 kg')).toBeInTheDocument();
    expect(screen.getByText('73 ekor')).toBeInTheDocument();
    expect(screen.getByText('0,37 kg/ekor')).toBeInTheDocument();
    expect(screen.getByText('~2,7 ekor/kg')).toBeInTheDocument();

    const ledgerTable = await screen.findByRole('table');
    expect(within(ledgerTable).getByText('MS0001')).toBeInTheDocument();
    expect(within(ledgerTable).getByText('PN001')).toBeInTheDocument();
    expect(
      within(ledgerTable).getByText('Sortir Kolam Budidaya 1'),
    ).toBeInTheDocument();
    expect(within(ledgerTable).getByText('Kolam jual')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Keterangan jenis mutasi'),
    ).not.toBeInTheDocument();
  });

  it('shows low-stock warning alert and zero-stock average fallback', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...initialProduct,
      saldo_kg: 0,
      saldo_ekor: 0,
    });
    vi.mocked(fetchInventoryMovements).mockResolvedValue({
      mutasi_stok: [],
      paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
    });

    openInventoryPage();

    expect(
      await screen.findByText(/Stok siap jual menipis/i),
    ).toBeInTheDocument();
    expect(screen.getByText('— kg/ekor')).toBeInTheDocument();
    expect(screen.getByText('Acuan produk: ~2,5 ekor/kg')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Catat Ikan Mati' }),
    ).toBeDisabled();
    expect(
      await screen.findByText('Belum ada riwayat mutasi stok'),
    ).toBeInTheDocument();
  });

  it('disables Catat Ikan Mati when only one stock unit is zero', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...initialProduct,
      saldo_kg: 0,
      saldo_ekor: 5,
    });
    openInventoryPage('?action=kematian');

    expect(
      await screen.findByRole('button', { name: 'Catat Ikan Mati' }),
    ).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates and submits Tambah Stok Jual, updating live header stock', async () => {
    vi.mocked(recordInventoryMovement).mockResolvedValue({
      produk: {
        ...initialProduct,
        saldo_kg: 39.4,
        saldo_ekor: 103,
      },
      mutasi: {
        id: 'mov-3',
        id_mutasi: 'MS0003',
        id_produk: 'prod-1',
        id_transaksi_ref: null,
        waktu: '2026-11-24T10:00:00+07:00',
        jenis: 'masuk',
        perubahan_kg: 12.5,
        perubahan_ekor: 30,
        saldo_kg: 39.4,
        saldo_ekor: 103,
        id_referensi: 'PN001',
        keterangan: 'Sortir pagi',
        dibuat_oleh: 'admin-1',
        admin: 'Pemilik',
        sumber_data: 'sistem',
      },
      message: 'Stok siap jual berhasil ditambahkan.',
    });

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Tambah Stok Jual' }),
    );
    const dialog = screen.getByRole('dialog');

    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Tambah Stok' }),
    );
    expect(
      within(dialog).getByText('Berat (kg) minimal 0,01 kg.'),
    ).toBeInTheDocument();
    expect(recordInventoryMovement).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Berat Masuk'), '12.50');
    await user.type(within(dialog).getByLabelText('Jumlah Ikan'), '30');
    await user.type(within(dialog).getByLabelText(/ID Referensi/), 'PN001');
    await user.type(within(dialog).getByLabelText(/Keterangan/), 'Sortir pagi');
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Tambah Stok' }),
    );

    await waitFor(() => expect(recordInventoryMovement).toHaveBeenCalledOnce());
    expect(recordInventoryMovement).toHaveBeenCalledWith({
      jenis: 'masuk',
      berat_kg: 12.5,
      jumlah_ekor: 30,
      id_referensi: 'PN001',
      keterangan: 'Sortir pagi',
    });
    expect(
      await screen.findByLabelText('Stok siap jual 39,40 kg • 103 ekor'),
    ).toBeInTheDocument();
  });

  it('estimates mortality weight and refreshes product on 409 conflict', async () => {
    vi.mocked(recordInventoryMovement).mockRejectedValueOnce(
      new AxiosError('Conflict', undefined, undefined, undefined, {
        status: 409,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          error: {
            code: 'INSUFFICIENT_INVENTORY',
            message:
              'Stok tidak mencukupi. Sisa stok saat ini: 26,90 kg (73 ekor).',
          },
        },
      }),
    );

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Catat Ikan Mati' }),
    );
    const dialog = screen.getByRole('dialog');

    await user.type(within(dialog).getByLabelText('Jumlah Ikan Mati'), '5');
    await user.click(
      within(dialog).getByRole('button', { name: /Estimasi dari acuan/i }),
    );
    expect(within(dialog).getByLabelText('Berat Ikan Mati')).toHaveValue(
      '2,00',
    );

    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Catatan Kematian' }),
    );
    expect(
      await within(dialog).findByText(
        'Stok tidak mencukupi. Sisa stok saat ini: 26,90 kg (73 ekor).',
      ),
    ).toBeInTheDocument();
    expect(fetchAdminProduct).toHaveBeenCalledTimes(2);
  });

  it('supports Target Stok Aktual, Penyesuaian (+/-), dot-to-comma conversion, and mandatory notes in Koreksi Stok', async () => {
    vi.mocked(recordInventoryMovement).mockResolvedValue({
      produk: {
        ...initialProduct,
        saldo_kg: 26.6,
        saldo_ekor: 73,
      },
      mutasi: sampleMovements[0]!,
      message: 'Koreksi stok berhasil disimpan.',
    });

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Koreksi Stok' }),
    );
    const dialog = screen.getByRole('dialog');

    const targetWeight = within(dialog).getByLabelText(
      'Berat Aktual Timbangan',
    );
    expect(targetWeight).toHaveValue('26,90');
    await user.clear(targetWeight);
    await user.type(targetWeight, '26.60');
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    expect(targetWeight).toHaveValue('26,60');
    expect(
      within(dialog).getByText('Catatan koreksi wajib diisi.'),
    ).toBeInTheDocument();
    expect(recordInventoryMovement).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByLabelText('Keterangan / Alasan Koreksi'),
      'Susut bobot',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    await waitFor(() => expect(recordInventoryMovement).toHaveBeenCalledOnce());
    expect(recordInventoryMovement).toHaveBeenCalledWith({
      jenis: 'koreksi',
      perubahan_kg: -0.3,
      perubahan_ekor: 0,
      keterangan: 'Susut bobot',
    });

    await user.click(screen.getByRole('button', { name: 'Koreksi Stok' }));
    const deltaDialog = screen.getByRole('dialog');
    await user.click(
      within(deltaDialog).getByRole('button', { name: 'Penyesuaian (+/-)' }),
    );
    const deltaWeight = within(deltaDialog).getByLabelText(
      'Perubahan Berat (+/-)',
    );
    const deltaFish = within(deltaDialog).getByLabelText(
      'Perubahan Ikan (+/-)',
    );
    await user.clear(deltaWeight);
    await user.type(deltaWeight, '+1.25');
    await user.clear(deltaFish);
    await user.type(deltaFish, '3');
    await user.type(
      within(deltaDialog).getByLabelText('Keterangan / Alasan Koreksi'),
      'Sortir ulang',
    );
    await user.click(
      within(deltaDialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    await waitFor(() =>
      expect(recordInventoryMovement).toHaveBeenCalledTimes(2),
    );
    expect(recordInventoryMovement).toHaveBeenLastCalledWith({
      jenis: 'koreksi',
      perubahan_kg: 1.25,
      perubahan_ekor: 3,
      keterangan: 'Sortir ulang',
    });
  });

  it('filters ledger, validates custom date range, paginates, retries errors, and handles ?action=masuk', async () => {
    vi.mocked(fetchInventoryMovements)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce({
        mutasi_stok: sampleMovements,
        paginasi: { halaman: 1, batas: 20, total: 25, total_halaman: 2 },
      })
      .mockResolvedValue({
        mutasi_stok: sampleMovements,
        paginasi: { halaman: 2, batas: 20, total: 25, total_halaman: 2 },
      });

    openInventoryPage('?action=masuk');
    const user = userEvent.setup();

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Batal' }));

    await user.click(await screen.findByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText('Halaman 1 dari 2 (25 mutasi)'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ halaman: 2 }),
        expect.any(AbortSignal),
      ),
    );

    await user.selectOptions(
      screen.getByLabelText('Filter alasan mutasi'),
      'kematian',
    );
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ jenis: 'kematian', halaman: 1 }),
        expect.any(AbortSignal),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Semua Tanggal' }));
    await user.type(screen.getByLabelText('Dari Tanggal'), '2026-11-25');
    await user.type(screen.getByLabelText('Sampai Tanggal'), '2026-11-20');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Tanggal mulai tidak boleh melebihi tanggal akhir.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '7 Hari Terakhir' }));
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({
          jenis: 'kematian',
          tanggal_mulai: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          tanggal_akhir: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          halaman: 1,
        }),
        expect.any(AbortSignal),
      ),
    );
  });

  it('pre-fills masuk reference and notes and shows harvest reference alert when opened from harvest shortcut', async () => {
    openInventoryPage(
      '?action=masuk&idReferensi=PN001&notes=Hasil+sortir+panen+Kolam+Budidaya+1+%E2%80%94+24+Nov+2026&harvestWeight=36.50&harvestFish=100',
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Berat Masuk')).toHaveValue('');
    expect(within(dialog).getByLabelText('Jumlah Ikan')).toHaveValue('');
    expect(within(dialog).getByLabelText(/ID Referensi/)).toHaveValue('PN001');
    expect(within(dialog).getByLabelText(/Keterangan/)).toHaveValue(
      'Hasil sortir panen Kolam Budidaya 1 — 24 Nov 2026',
    );
    expect(
      within(dialog).getByText(
        /Panen tercatat 100 ekor \/ 36,50 kg\. Timbang dan hitung ulang ikan yang layak dijual/,
      ),
    ).toBeInTheDocument();
  });

  it('exports filtered inventory movements CSV', async () => {
    vi.mocked(downloadCsvExport).mockResolvedValue('mutasi-stok.csv');
    openInventoryPage();
    const user = userEvent.setup();

    await screen.findByText('Sortir Kolam Budidaya 1');
    await user.selectOptions(
      screen.getByLabelText('Filter alasan mutasi'),
      'masuk',
    );
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ jenis: 'masuk' }),
        expect.any(AbortSignal),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('inventory-movements', {
        jenis: 'masuk',
      }),
    );
  });

  it('shows Data contoh badge and notice only when synthetic movements are listed', async () => {
    const first = openInventoryPage();
    await screen.findByText('Sortir Kolam Budidaya 1');
    expect(screen.queryByText('Data contoh')).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(fetchInventoryMovements).mockResolvedValue({
      mutasi_stok: [{ ...sampleMovements[0]!, sumber_data: 'sintetis' }],
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
    });
    openInventoryPage();
    expect(
      await screen.findByText(
        /Riwayat mutasi stok di bawah memuat data contoh \(sintetis\)/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Data contoh').length).toBeGreaterThanOrEqual(1);
  });
});
