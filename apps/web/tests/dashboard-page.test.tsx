import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import {
  fetchDashboardSummary,
  type DashboardSummary,
} from '../src/api/dashboard';
import { downloadCsvExport } from '../src/api/exports';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import App from '../src/app';
import * as dsForecast from '../src/lib/ds-forecast';

const session = vi.hoisted(
  () =>
    ({
      status: 'authenticated',
      user: {
        id: 'admin-1',
        name: 'Fathir',
        email: 'admin@example.test',
        role: 'admin',
      },
      notice: null,
    }) as SessionSnapshot,
);

const sampleProduct: AdminProduct = {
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

const sampleSummary: DashboardSummary = {
  periode: {
    tanggal_mulai: '2026-11-18',
    tanggal_akhir: '2026-11-24',
    granularitas_seri: 'hari',
  },
  ringkasan_stok: {
    saldo_kg: 26.9,
    saldo_ekor: 73,
    batas_stok_menipis_kg: 10,
    stok_menipis: false,
    harga_per_kg_rp: 45000,
  },
  penjualan: {
    jumlah_selesai: 38,
    total_rp: 4860000,
    total_berat_kg: 108,
    total_ekor: 274,
    rata_harga_per_kg_rp: 45000,
    rincian_metode_pengambilan: [
      {
        metode_pengambilan: 'lokasi',
        jumlah: 20,
        persentase: 52,
        berat_kg: 56,
        total_rp: 2520000,
      },
      {
        metode_pengambilan: 'cod',
        jumlah: 12,
        persentase: 31,
        berat_kg: 34,
        total_rp: 1530000,
      },
      {
        metode_pengambilan: 'antar',
        jumlah: 6,
        persentase: 17,
        berat_kg: 18,
        total_rp: 810000,
      },
    ],
    seri_kas_masuk: [
      {
        kunci: '2026-11-18',
        label: '18 Nov 2026',
        label_singkat: '18 Nov',
        label_ringkas: '18',
        tanggal_mulai: '2026-11-18',
        tanggal_akhir: '2026-11-18',
        total_rp: 540000,
        jumlah_transaksi: 4,
      },
      {
        kunci: '2026-11-24',
        label: '24 Nov 2026',
        label_singkat: '24 Nov',
        label_ringkas: '24',
        tanggal_mulai: '2026-11-24',
        tanggal_akhir: '2026-11-24',
        total_rp: 855000,
        jumlah_transaksi: 7,
      },
    ],
  },
  kematian: {
    jumlah_kejadian: 2,
    berat_kg: 4.2,
    jumlah_ekor: 11,
    estimasi_kerugian_rp: 189000,
  },
  panen_vs_stok_masuk: {
    panen_berat_kg: 165,
    panen_ekor: 420,
    masuk_berat_kg: 124.5,
    masuk_ekor: 310,
  },
  mengandung_data_contoh: false,
};

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/dashboard', async (original) => ({
  ...(await original<typeof import('../src/api/dashboard')>()),
  fetchDashboardSummary: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function openDashboard() {
  window.history.replaceState(null, '', '/dashboard');
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  session.status = 'authenticated';
  vi.mocked(fetchAdminProduct).mockResolvedValue(sampleProduct);
  vi.mocked(fetchDashboardSummary).mockResolvedValue(sampleSummary);
  vi.mocked(downloadCsvExport).mockResolvedValue('transaksi.csv');
});

describe('DashboardPage (Phase 7 KPI & CSV hub)', () => {
  it('renders KPI cards, charts, pickup breakdown, harvest comparison, and quick actions', async () => {
    openDashboard();

    expect(
      await screen.findByRole('heading', { name: 'Ringkasan usaha' }),
    ).toBeInTheDocument();

    expect(await screen.findByText('Total Kas Masuk')).toBeInTheDocument();
    expect(screen.getAllByText('Rp 4.860.000')).toHaveLength(2);
    expect(screen.getByText('38 transaksi selesai')).toBeInTheDocument();
    expect(screen.getByText('108,00 kg')).toBeInTheDocument();
    expect(
      screen.getByText('274 ekor • rata-rata Rp 45.000/kg'),
    ).toBeInTheDocument();
    expect(screen.getByText('4,20 kg • 11 ekor')).toBeInTheDocument();
    expect(
      screen.getByText('Estimasi potensi hilang: Rp 189.000'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Tren Kas Masuk Harian (Rp)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: '18 Nov 2026: Rp 540.000 (4 transaksi)',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', {
        name: '18 Nov 2026: Rp 540.000 (4 transaksi)',
      }),
    );
    expect(
      screen.getByText('18 Nov 2026: Rp 540.000 (4 transaksi)'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: /Ambil di Lokasi: 52%/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('165,00 kg')).toBeInTheDocument();
    expect(screen.getByText('124,50 kg')).toBeInTheDocument();

    expect(
      screen.getByRole('link', { name: /Catat Transaksi/i }),
    ).toHaveAttribute('href', '/dashboard/transactions?action=create');
    expect(
      screen.getByRole('link', { name: /Tambah Stok Jual/i }),
    ).toHaveAttribute('href', '/dashboard/inventory?action=masuk');
    expect(screen.getByRole('link', { name: /Catat Panen/i })).toHaveAttribute(
      'href',
      '/dashboard/harvests?action=create',
    );
    expect(
      screen.getByRole('link', { name: /Catat Ikan Mati/i }),
    ).toHaveAttribute('href', '/dashboard/inventory?action=kematian');
  });

  it('renders Analisis & Perkiraan external menu in sidebar and mobile bottom nav with divider and primary styling', async () => {
    openDashboard();

    await screen.findByRole('heading', { name: 'Ringkasan usaha' });

    const desktopNav = screen.getByRole('navigation', { name: 'Menu admin' });
    expect(within(desktopNav).getByRole('separator')).toBeInTheDocument();

    const sidebarLink = within(desktopNav).getByRole('link', {
      name: /Analisis & Perkiraan/i,
    });
    expect(sidebarLink).toHaveAttribute(
      'href',
      'https://dasbor-gurami-mang-ujang.streamlit.app/',
    );
    expect(sidebarLink).toHaveAttribute('target', '_blank');
    expect(sidebarLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(sidebarLink).toHaveClass('text-primary');

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navigasi bawah admin',
    });
    const mobileLink = within(mobileNav).getByRole('link', {
      name: /Analisis/i,
    });
    expect(mobileLink).toHaveAttribute(
      'href',
      'https://dasbor-gurami-mang-ujang.streamlit.app/',
    );
    expect(mobileLink).toHaveAttribute('target', '_blank');
    expect(mobileLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(mobileLink).toHaveClass('text-primary');
  });

  it('renders the Analisis & perkiraan stok card from prediksi_stok_web.json with DS dashboard links', async () => {
    openDashboard();

    const heading = await screen.findByRole('heading', {
      name: 'Analisis & perkiraan stok',
    });
    const forecastCard = heading.closest('[data-slot="card"]');
    expect(forecastCard).not.toBeNull();
    const card = within(forecastCard as HTMLElement);

    expect(card.getByText('Hasil model')).toBeInTheDocument();
    expect(card.getByText('Data contoh s.d. 23 Des 2026')).toBeInTheDocument();
    expect(
      card.getByText(/Stok diperkirakan habis sekitar 8 Jan 2027/i),
    ).toBeInTheDocument();
    expect(card.getByText(/44 ekor \(7,7 kg\)/i)).toBeInTheDocument();
    expect(
      card.getByText(/siapkan panen sebelum 8 Jan\./i),
    ).toBeInTheDocument();

    expect(card.getByText('Stok per 23 Des 2026')).toBeInTheDocument();
    expect(card.getByText('86 ekor')).toBeInTheDocument();
    expect(card.getByText('setara 23,0 kg')).toBeInTheDocument();

    expect(card.getByText('Perkiraan terjual 4 minggu')).toBeInTheDocument();
    expect(card.getByText('130 ekor')).toBeInTheDocument();
    expect(card.getByText(/±7 ekor · setara 30,7 kg/)).toBeInTheDocument();

    expect(card.getByText('Stok habis sekitar')).toBeInTheDocument();
    expect(card.getByText('8 Jan 2027')).toBeInTheDocument();
    expect(card.getByText('16 hari setelah 23 Des')).toBeInTheDocument();

    expect(card.getByText('Minggu 1 · 24–30 Des')).toBeInTheDocument();
    expect(card.getByText('Sisa 48 ekor · Aman')).toBeInTheDocument();
    expect(card.getByText('Minggu 2 · 31 Des–6 Jan')).toBeInTheDocument();
    expect(card.getByText('Sisa 11 ekor · Menipis')).toBeInTheDocument();
    expect(card.getByText('Minggu 3 · 7–13 Jan')).toBeInTheDocument();
    expect(card.getByText('Kurang 17 ekor')).toBeInTheDocument();
    expect(card.getByText('Minggu 4 · 14–20 Jan')).toBeInTheDocument();
    expect(card.getByText('Kurang 44 ekor')).toBeInTheDocument();
    expect(card.getByRole('status')).toHaveTextContent(
      /Stok diperkirakan habis sekitar 8 Jan 2027/i,
    );
    expect(
      card.getByText(/tidak mengikuti filter periode di web/i),
    ).toBeInTheDocument();

    const salesBookLink = card.getByRole('link', {
      name: /Buku penjualan 2026/i,
    });
    expect(salesBookLink).toHaveAttribute(
      'href',
      'https://dasbor-gurami-mang-ujang.streamlit.app/',
    );
    expect(salesBookLink).toHaveAttribute('target', '_blank');

    const monitorLink = card.getByRole('link', { name: /Pantau stok/i });
    expect(monitorLink).toHaveAttribute(
      'href',
      'https://dasbor-gurami-mang-ujang.streamlit.app/pantau',
    );
    expect(monitorLink).toHaveAttribute('target', '_blank');

    const detailLink = card.getByRole('link', { name: /Rincian perkiraan/i });
    expect(detailLink).toHaveAttribute(
      'href',
      'https://dasbor-gurami-mang-ujang.streamlit.app/perkiraan',
    );
    expect(detailLink).toHaveAttribute('target', '_blank');
  });

  it('hides the stock forecast card when prediksi_stok_web.json is missing or unreadable', async () => {
    const spy = vi.spyOn(dsForecast, 'loadStockForecast').mockReturnValue(null);
    try {
      openDashboard();
      await screen.findByRole('heading', { name: 'Ringkasan usaha' });
      expect(
        screen.queryByRole('heading', { name: 'Analisis & perkiraan stok' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Hasil model')).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('switches period presets, validates custom dates, and updates chart granularity heading', async () => {
    vi.mocked(fetchDashboardSummary)
      .mockResolvedValueOnce(sampleSummary)
      .mockResolvedValueOnce({
        ...sampleSummary,
        periode: {
          tanggal_mulai: '2026-10-26',
          tanggal_akhir: '2026-11-24',
          granularitas_seri: 'minggu',
        },
      })
      .mockResolvedValue({
        ...sampleSummary,
        periode: {
          tanggal_mulai: '2026-07-01',
          tanggal_akhir: '2026-11-24',
          granularitas_seri: 'bulan',
        },
      });

    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('Total Kas Masuk');

    await user.click(screen.getByRole('button', { name: '30 Hari' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Tren Kas Masuk Mingguan (Rp)',
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Kustom' }));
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

    await user.clear(fromInput);
    await user.type(fromInput, '1969-12-31');
    await user.clear(toInput);
    await user.type(toInput, '1970-01-10');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Tanggal filter tidak boleh sebelum 1970-01-01.'),
    ).toBeInTheDocument();

    await user.clear(fromInput);
    await user.type(fromInput, '2020-01-01');
    await user.clear(toInput);
    await user.type(toInput, '2026-11-24');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Rentang tanggal dasbor maksimal 1827 hari (5 tahun).'),
    ).toBeInTheDocument();

    await user.clear(fromInput);
    await user.type(fromInput, '2026-07-01');
    await user.clear(toInput);
    await user.type(toInput, '2026-11-24');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));

    expect(
      await screen.findByRole('heading', {
        name: 'Tren Kas Masuk Bulanan (Rp)',
      }),
    ).toBeInTheDocument();
    expect(fetchDashboardSummary).toHaveBeenLastCalledWith(
      { tanggal_mulai: '2026-07-01', tanggal_akhir: '2026-11-24' },
      expect.any(AbortSignal),
    );
  });

  it('shows low-stock alert, disables mortality action at 0 stock, and retries failed summary fetch', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...sampleProduct,
      saldo_kg: 0,
      saldo_ekor: 0,
    });
    vi.mocked(fetchDashboardSummary)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        ...sampleSummary,
        ringkasan_stok: {
          saldo_kg: 0,
          saldo_ekor: 0,
          batas_stok_menipis_kg: 10,
          stok_menipis: true,
          harga_per_kg_rp: 45000,
        },
      });

    openDashboard();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText(/Stok siap jual menipis/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Catat Ikan Mati/i }),
    ).toBeDisabled();
  });

  it('keeps resolved period subtitle aligned when a preset switch fails', async () => {
    vi.mocked(fetchDashboardSummary)
      .mockResolvedValueOnce(sampleSummary)
      .mockRejectedValueOnce(new Error('Network down'));

    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('7 hari terakhir');
    await user.click(screen.getByRole('button', { name: '30 Hari' }));

    expect(
      await screen.findByRole('button', { name: 'Muat ulang' }),
    ).toBeInTheDocument();
    expect(screen.getByText('7 hari terakhir')).toBeInTheDocument();
    expect(screen.queryByText('30 hari terakhir')).not.toBeInTheDocument();
  });

  it('downloads CSV reports from desktop Unduh CSV menu and mobile Aksi Cepat sheet with active period filter', async () => {
    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('Total Kas Masuk');

    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));

    const popover = screen.getByLabelText('Pilih laporan CSV');
    await user.click(
      within(popover).getByRole('button', { name: 'Transaksi.csv' }),
    );

    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('transactions', {
        tanggal_mulai: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        tanggal_akhir: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );

    // Also verify mobile ActionSheet CSV section closes on success
    await user.click(screen.getByRole('button', { name: /Aksi Cepat/i }));
    const sheet = screen.getByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Panen.csv' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('harvests', {
        tanggal_mulai: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        tanggal_akhir: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('shows Data contoh badge and notice only when synthetic data is present', async () => {
    const first = openDashboard();
    await screen.findByRole('heading', { name: 'Ringkasan usaha' });
    expect(
      screen.queryByText(
        /Sebagian atau seluruh angka pada tampilan ini berasal dari data contoh/i,
      ),
    ).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(fetchDashboardSummary).mockResolvedValue({
      ...sampleSummary,
      mengandung_data_contoh: true,
    });
    openDashboard();
    expect(
      await screen.findByText(
        /Sebagian atau seluruh angka pada tampilan ini berasal dari data contoh/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Data contoh')).toBeInTheDocument();
  });
});
