import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import {
  createHarvest,
  deleteHarvest,
  fetchHarvests,
  updateHarvest,
  type HarvestRecord,
} from '../src/api/harvest';
import { fetchInventoryMovements } from '../src/api/inventory';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import App from '../src/app';
import { getTodayJakartaYmd } from '../src/lib/format';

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
  saldo_kg: 0,
  saldo_ekor: 0,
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

const sampleHarvests: HarvestRecord[] = [
  {
    id: 'harv-1',
    id_panen: 'PN001',
    tanggal_panen: '2026-11-24',
    kolam: 'Kolam Budidaya 1',
    jumlah_ekor: 100,
    berat_kg: 36.5,
    catatan: '80 ekor layak jual, 20 dikembalikan',
    sumber_data: 'sistem',
    dibuat_oleh: 'admin-1',
    nama_pembuat: 'Pemilik',
    diperbarui_oleh: 'admin-1',
    nama_pembaru: 'Pemilik',
    dibuat_pada: '2026-11-24T08:00:00+07:00',
    diperbarui_pada: '2026-11-24T08:00:00+07:00',
  },
];

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/harvest', async (original) => ({
  ...(await original<typeof import('../src/api/harvest')>()),
  fetchHarvests: vi.fn(),
  createHarvest: vi.fn(),
  updateHarvest: vi.fn(),
  deleteHarvest: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  fetchInventoryMovements: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function openHarvestsPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/harvests${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchHarvests).mockResolvedValue({
    panen: sampleHarvests,
    ringkasan: {
      total_berat_kg: 36.5,
      total_ekor: 100,
    },
    paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
  });
  vi.mocked(fetchInventoryMovements).mockResolvedValue({
    mutasi_stok: [],
    paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
  });
});

describe('HarvestsPage', () => {
  it('loads Bulan Ini summary and creates a harvest note with live average calculation', async () => {
    const today = getTodayJakartaYmd();
    vi.mocked(createHarvest).mockResolvedValueOnce({
      panen: {
        ...sampleHarvests[0]!,
        id: 'harv-2',
        id_panen: 'PN002',
        tanggal_panen: today,
        jumlah_ekor: 80,
        berat_kg: 32,
        kolam: 'Kolam Budidaya 2',
        catatan: 'Sortir pagi',
      },
      message: 'Catatan panen berhasil disimpan.',
    });

    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();
    expect(await screen.findAllByText('100 ekor • 36,50 kg')).not.toHaveLength(
      0,
    );
    expect(screen.getByText('PN001')).toBeInTheDocument();
    expect(screen.getByText('Total Panen Bulan Ini')).toBeInTheDocument();

    const fishInput = screen.getByLabelText('Jumlah Ikan Dipanen');
    const weightInput = screen.getByLabelText('Total Berat Panen');
    await user.type(fishInput, '100');
    await user.type(weightInput, '36.50');

    expect(screen.getByText('~2,74 ekor/kg')).toBeInTheDocument();

    await user.clear(fishInput);
    await user.type(fishInput, '80');
    await user.clear(weightInput);
    await user.type(weightInput, '32');
    await user.type(
      screen.getByLabelText(/Lokasi \/ Nama Kolam/),
      'Kolam Budidaya 2',
    );
    await user.type(
      screen.getByLabelText(/Catatan Panen \/ Sortir/),
      'Sortir pagi',
    );

    await user.click(
      screen.getByRole('button', { name: 'Simpan Catatan Panen' }),
    );

    await waitFor(() => expect(createHarvest).toHaveBeenCalledTimes(1));
    expect(createHarvest).toHaveBeenCalledWith({
      tanggal_panen: today,
      jumlah_ekor: 80,
      berat_kg: 32,
      kolam: 'Kolam Budidaya 2',
      catatan: 'Sortir pagi',
    });
  });

  it('edits and deletes a harvest note via ActionSheet dialogs', async () => {
    vi.mocked(updateHarvest).mockResolvedValueOnce({
      panen: {
        ...sampleHarvests[0]!,
        jumlah_ekor: 105,
      },
      message: 'Catatan panen berhasil diperbarui.',
    });
    vi.mocked(deleteHarvest).mockResolvedValueOnce({
      id_terhapus: 'harv-1',
      message: 'Catatan panen berhasil dihapus.',
    });

    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findAllByText('80 ekor layak jual, 20 dikembalikan'),
    ).not.toHaveLength(0);

    await user.click(screen.getAllByRole('button', { name: /^Edit\b/ })[0]!);
    const editDialog = await screen.findByRole('dialog');
    const editFish = within(editDialog).getByLabelText('Jumlah Ikan Dipanen');
    await user.clear(editFish);
    await user.type(editFish, '105');
    await user.click(
      within(editDialog).getByRole('button', { name: 'Simpan Perubahan' }),
    );

    await waitFor(() => expect(updateHarvest).toHaveBeenCalledTimes(1));
    expect(updateHarvest).toHaveBeenCalledWith('harv-1', {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 105,
      berat_kg: 36.5,
      kolam: 'Kolam Budidaya 1',
      catatan: '80 ekor layak jual, 20 dikembalikan',
    });

    await user.click(screen.getAllByRole('button', { name: /^Hapus\b/ })[0]!);
    const deleteDialog = await screen.findByRole('dialog');
    expect(within(deleteDialog).getByText('PN001')).toBeInTheDocument();
    expect(
      within(deleteDialog).getByText(
        /Menghapus catatan panen tidak mengubah stok siap jual/,
      ),
    ).toBeInTheDocument();
    await user.click(
      within(deleteDialog).getByRole('button', { name: 'Hapus Catatan' }),
    );

    await waitFor(() => expect(deleteHarvest).toHaveBeenCalledWith('harv-1'));
  });

  it('navigates to Inventory restock dialog with pre-filled id_referensi & origin note and returns on cancel', async () => {
    openHarvestsPage();
    const user = userEvent.setup();

    const shortcutButtons = await screen.findAllByRole('button', {
      name: /Buka Form Stok Jual/,
    });
    await user.click(shortcutButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Tambah Stok Jual' }),
    ).toBeInTheDocument();

    expect(within(dialog).getByLabelText('Berat Masuk')).toHaveValue('');
    expect(within(dialog).getByLabelText('Jumlah Ikan')).toHaveValue('');
    expect(within(dialog).getByLabelText(/ID Referensi/)).toHaveValue('PN001');
    expect(within(dialog).getByLabelText(/Keterangan/)).toHaveValue(
      'Hasil sortir panen Kolam Budidaya 1 — 24 Nov 2026',
    );
    expect(
      within(dialog).getByText(
        /Panen tercatat 100 ekor \/ 36,50 kg\. Timbang dan hitung ulang ikan yang layak dijual; angka panen tidak disalin ke stok\./,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/dashboard/harvests');
  });

  it('validates form inputs, handles fetch errors, empty state, pagination, and ?action=create', async () => {
    vi.mocked(fetchHarvests)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        panen: sampleHarvests,
        ringkasan: {
          total_berat_kg: 36.5,
          total_ekor: 100,
        },
        paginasi: { halaman: 1, batas: 20, total: 25, total_halaman: 2 },
      })
      .mockResolvedValueOnce({
        panen: [],
        ringkasan: {
          total_berat_kg: 0,
          total_ekor: 0,
        },
        paginasi: { halaman: 2, batas: 20, total: 0, total_halaman: 1 },
      });

    openHarvestsPage('?action=create');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('button', { name: 'Muat ulang' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Tanggal Panen')).toHaveFocus();

    await user.type(screen.getByLabelText('Jumlah Ikan Dipanen'), '0');
    await user.type(screen.getByLabelText('Total Berat Panen'), '1.234');
    await user.click(
      screen.getByRole('button', { name: 'Simpan Catatan Panen' }),
    );
    expect(
      screen.getByText('Jumlah ikan (ekor) minimal 1 ekor.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Total berat (kg) maksimal 2 angka di belakang koma.'),
    ).toBeInTheDocument();
    expect(createHarvest).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText('Halaman 1 dari 2 (25 catatan)'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(
      await screen.findByText('Belum ada catatan panen'),
    ).toBeInTheDocument();
  });

  it('filters by date range presets, validates custom dates, and filters by kolam', async () => {
    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bulan Ini' }));
    const fromInput = screen.getByLabelText('Dari Tanggal');
    const toInput = screen.getByLabelText('Sampai Tanggal');
    await user.clear(fromInput);
    await user.type(fromInput, '2026-11-25');
    await user.clear(toInput);
    await user.type(toInput, '2026-11-20');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Tanggal mulai tidak boleh melebihi tanggal akhir.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Semua Tanggal' }));
    await waitFor(() =>
      expect(fetchHarvests).toHaveBeenLastCalledWith(
        expect.objectContaining({ halaman: 1 }),
        expect.any(AbortSignal),
      ),
    );

    await user.type(screen.getByLabelText('Filter lokasi kolam'), 'Budidaya 1');
    await waitFor(() =>
      expect(fetchHarvests).toHaveBeenLastCalledWith(
        expect.objectContaining({ kolam: 'Budidaya 1', halaman: 1 }),
        expect.any(AbortSignal),
      ),
    );

    vi.mocked(downloadCsvExport).mockResolvedValue('panen.csv');
    await user.click(
      screen.getByRole('button', { name: 'Unduh CSV riwayat panen' }),
    );
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('harvests', {
        kolam: 'Budidaya 1',
      }),
    );
  });

  it('shows Data contoh badge and notice only when synthetic harvests are listed', async () => {
    const first = openHarvestsPage();
    await screen.findAllByText('Kolam Budidaya 1');
    expect(screen.queryByText('Data contoh')).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(fetchHarvests).mockResolvedValue({
      panen: [{ ...sampleHarvests[0]!, sumber_data: 'sintetis' }],
      ringkasan: { total_berat_kg: 36.5, total_ekor: 100 },
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
    });
    openHarvestsPage();
    expect(
      await screen.findByText(
        /Daftar catatan panen di bawah memuat data contoh \(sintetis\)/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Data contoh').length).toBeGreaterThanOrEqual(1);
  });
});
