import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import { recordInventoryMovement } from '../src/api/inventory';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import {
  createTransaction,
  fetchTransactions,
  voidTransaction,
  type TransactionRecord,
} from '../src/api/transaction';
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

const completedTx: TransactionRecord = {
  id: 'tx-1',
  id_transaksi: 'TRX0001',
  id_produk: 'prod-1',
  tanggal_transaksi: '2026-11-24',
  waktu_dicatat: '2026-11-24T10:30:00+07:00',
  nama_pembeli: 'Budi Santoso',
  berat_kg: 3.1,
  jumlah_ekor: 7,
  harga_per_kg_rp: 45000,
  total_rp: 139500,
  metode_pengambilan: 'cod',
  status: 'selesai',
  alasan_pembatalan: null,
  waktu_dibatalkan: null,
  catatan: 'Dibersihkan',
  sumber_data: 'sistem',
  dibatalkan_oleh: null,
  nama_pembatal: null,
  dibuat_oleh: 'admin-1',
  nama_pembuat: 'Pemilik',
};

const voidedTx: TransactionRecord = {
  id: 'tx-2',
  id_transaksi: 'TRX0002',
  id_produk: 'prod-1',
  tanggal_transaksi: '2026-11-23',
  waktu_dicatat: '2026-11-23T10:00:00+07:00',
  nama_pembeli: 'Rina',
  berat_kg: 3.1,
  jumlah_ekor: 7,
  harga_per_kg_rp: 45000,
  total_rp: 139500,
  metode_pengambilan: 'lokasi',
  status: 'dibatalkan',
  alasan_pembatalan: 'Salah memasukkan berat transaksi',
  waktu_dibatalkan: '2026-11-23T12:00:00+07:00',
  catatan: 'Salah catat',
  sumber_data: 'sistem',
  dibatalkan_oleh: 'admin-1',
  nama_pembatal: 'Pemilik',
  dibuat_oleh: 'admin-1',
  nama_pembuat: 'Pemilik',
};

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/transaction', async (original) => ({
  ...(await original<typeof import('../src/api/transaction')>()),
  fetchTransactions: vi.fn(),
  createTransaction: vi.fn(),
  voidTransaction: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  recordInventoryMovement: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function setupUserWithClipboard() {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  return { user, writeText };
}

function openTransactionsPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/transactions${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();

  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchTransactions).mockResolvedValue({
    transaksi: [completedTx, voidedTx],
    ringkasan: {
      jumlah_selesai: 1,
      total_rp: 139500,
      total_berat_kg: 3.1,
      total_ekor: 7,
    },
    paginasi: { halaman: 1, batas: 20, total: 2, total_halaman: 1 },
  });
});

describe('TransactionsPage', () => {
  it('auto-calculates cash inflow, creates a sale, opens WA receipt modal, and copies formatted receipt', async () => {
    const { user, writeText } = setupUserWithClipboard();
    const today = getTodayJakartaYmd();
    const savedTx: TransactionRecord = {
      ...completedTx,
      id: 'tx-3',
      id_transaksi: 'TRX0003',
      tanggal_transaksi: today,
      jumlah_ekor: 7,
      berat_kg: 3.1,
      harga_per_kg_rp: 43000,
      total_rp: 133300,
      metode_pengambilan: 'antar',
      nama_pembeli: 'Warung Sari',
      catatan: 'Antar jam 10',
    };

    vi.mocked(createTransaction).mockResolvedValueOnce({
      transaksi: savedTx,
      produk: {
        ...initialProduct,
        saldo_kg: 23.8,
        saldo_ekor: 66,
      },
      mutasi: {
        id: 'mov-3',
        id_mutasi: 'MS0003',
        id_produk: 'prod-1',
        id_transaksi_ref: 'tx-3',
        waktu: '2026-11-24T10:30:00+07:00',
        jenis: 'terjual',
        perubahan_kg: -3.1,
        perubahan_ekor: -7,
        saldo_kg: 23.8,
        saldo_ekor: 66,
        id_referensi: 'TRX0003',
        keterangan: 'Penjualan • Warung Sari',
        dibuat_oleh: 'admin-1',
        admin: 'Pemilik',
        sumber_data: 'sistem',
      },
      message: 'Transaksi penjualan berhasil disimpan.',
    });

    openTransactionsPage();

    expect(
      await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: /7 Hari Terakhir/i }),
    ).toBeInTheDocument();

    const priceInput = screen.getByLabelText(/Harga per Kg/i);
    expect(priceInput).toHaveValue('45000');

    await user.type(screen.getByLabelText(/Nama Pembeli/i), 'Warung Sari');
    await user.type(screen.getByLabelText(/Berat Terjual/i), '3.10');
    await user.type(screen.getByLabelText(/Jumlah Ikan Terjual/i), '7');

    await user.clear(priceInput);
    await user.type(priceInput, '43000');
    expect(
      screen.getByRole('button', { name: /Reset ke harga produk/i }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Catatan \(opsional\)/i),
      'Antar jam 10',
    );
    await user.click(screen.getByRole('radio', { name: 'Diantar' }));

    expect(
      screen.getByText(/3,10 kg × Rp 43\.000 = Rp 133\.300/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Saldo setelah transaksi: 23,80 kg • 66 ekor/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Simpan Transaksi/i }));

    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith({
        tanggal_transaksi: today,
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 43000,
        metode_pengambilan: 'antar',
        nama_pembeli: 'Warung Sari',
        catatan: 'Antar jam 10',
      });
    });

    const dialog = await screen.findByRole('dialog', {
      name: /Struk Pembelian WhatsApp/i,
    });
    expect(
      within(dialog).getByText(/\*STRUK PEMBELIAN — USAHA GURAME\*/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/No\. Transaksi: TRX0003/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Pengambilan: Diantar/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/\*Total Bayar: Rp 133\.300\*/),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /Salin Teks Struk/i }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0]?.[0]).toContain(
      '*STRUK PEMBELIAN — USAHA GURAME*',
    );
    expect(writeText.mock.calls[0]?.[0]).toContain(
      'Terima kasih atas pembelian Anda.',
    );
    expect(
      await within(dialog).findByText(/Struk berhasil disalin ke clipboard/i),
    ).toBeInTheDocument();
  });

  it('shows insufficient stock warning and opens InventoryDialog in-place without losing form state', async () => {
    const user = userEvent.setup();
    vi.mocked(recordInventoryMovement).mockResolvedValueOnce({
      produk: {
        ...initialProduct,
        saldo_kg: 36.9,
        saldo_ekor: 103,
      },
      mutasi: {
        id: 'mov-restock',
        id_mutasi: 'MS0004',
        id_produk: 'prod-1',
        id_transaksi_ref: null,
        waktu: '2026-11-24T11:00:00+07:00',
        jenis: 'masuk',
        perubahan_kg: 10,
        perubahan_ekor: 30,
        saldo_kg: 36.9,
        saldo_ekor: 103,
        id_referensi: null,
        keterangan: 'Tambah dari kolam',
        dibuat_oleh: 'admin-1',
        admin: 'Pemilik',
        sumber_data: 'sistem',
      },
      message: 'Stok siap jual berhasil ditambahkan.',
    });

    openTransactionsPage();
    await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i);

    await user.type(screen.getByLabelText(/Nama Pembeli/i), 'Restoran Jaya');
    await user.type(screen.getByLabelText(/Berat Terjual/i), '30');
    await user.type(screen.getByLabelText(/Jumlah Ikan Terjual/i), '80');

    expect(
      screen.getByText(/Berat transaksi \(30,00 kg\) melebihi stok siap jual/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Jumlah ikan \(80 ekor\) melebihi stok hidup/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tambah Stok Jual/i }));

    const stockDialog = await screen.findByRole('dialog', {
      name: /Tambah Stok Jual/i,
    });
    await user.type(within(stockDialog).getByLabelText(/Berat/i), '10');
    await user.type(within(stockDialog).getByLabelText(/Jumlah Ikan/i), '30');
    await user.click(
      within(stockDialog).getByRole('button', { name: /Simpan Tambah Stok/i }),
    );

    await waitFor(() => {
      expect(recordInventoryMovement).toHaveBeenCalledWith({
        jenis: 'masuk',
        berat_kg: 10,
        jumlah_ekor: 30,
        id_referensi: null,
        keterangan: '',
      });
    });

    expect(screen.getByLabelText(/Berat Terjual/i)).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText(/Nama Pembeli/i)).toHaveValue('Restoran Jaya');
    expect(screen.getByLabelText(/Berat Terjual/i)).toHaveValue('30');
    expect(screen.getByLabelText(/Jumlah Ikan Terjual/i)).toHaveValue('80');
    expect(
      screen.getByText(/Stok tersedia: 36,90 kg • 103 ekor/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/melebihi stok siap jual/i),
    ).not.toBeInTheDocument();
    expect(fetchTransactions).toHaveBeenCalledTimes(1);
  });

  it('links insufficient-stock alerts via aria-describedby and keeps Reset ke harga produk visible when price is cleared', async () => {
    const user = userEvent.setup();
    openTransactionsPage();
    await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i);

    const weightInput = screen.getByLabelText(/Berat Terjual/i);
    const fishInput = screen.getByLabelText(/Jumlah Ikan Terjual/i);
    const priceInput = screen.getByLabelText(/Harga per Kg/i);

    await user.type(weightInput, '30');
    await user.type(fishInput, '80');

    expect(weightInput).toHaveAttribute('aria-invalid', 'true');
    const weightDescribedId = weightInput.getAttribute('aria-describedby');
    expect(weightDescribedId).toBeTruthy();
    expect(document.getElementById(weightDescribedId!)).toHaveTextContent(
      /melebihi stok siap jual/i,
    );

    expect(fishInput).toHaveAttribute('aria-invalid', 'true');
    const fishDescribedId = fishInput.getAttribute('aria-describedby');
    expect(fishDescribedId).toBeTruthy();
    expect(document.getElementById(fishDescribedId!)).toHaveTextContent(
      /melebihi stok hidup/i,
    );

    await user.clear(priceInput);
    expect(
      screen.getByRole('button', { name: /Reset ke harga produk/i }),
    ).toBeInTheDocument();
  });

  it('copies row receipt in 1 click, hides copy on voided rows, and voids a transaction with reason', async () => {
    const { user, writeText } = setupUserWithClipboard();
    vi.mocked(voidTransaction).mockResolvedValueOnce({
      transaksi: {
        ...completedTx,
        status: 'dibatalkan',
        alasan_pembatalan: 'Salah timbang',
        waktu_dibatalkan: '2026-11-24T11:00:00+07:00',
        dibatalkan_oleh: 'admin-1',
        nama_pembatal: 'Pemilik',
      },
      produk: {
        ...initialProduct,
        saldo_kg: 30,
        saldo_ekor: 80,
      },
      mutasi: {
        id: 'mov-void',
        id_mutasi: 'MS0005',
        id_produk: 'prod-1',
        id_transaksi_ref: 'tx-1',
        waktu: '2026-11-24T11:00:00+07:00',
        jenis: 'batal_transaksi',
        perubahan_kg: 3.1,
        perubahan_ekor: 7,
        saldo_kg: 30,
        saldo_ekor: 80,
        id_referensi: 'TRX0001',
        keterangan: 'Salah timbang',
        dibuat_oleh: 'admin-1',
        admin: 'Pemilik',
        sumber_data: 'sistem',
      },
      message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
    });

    openTransactionsPage();

    const tableRegion = await screen.findByRole('region', {
      name: /Daftar Transaksi/i,
    });
    const rows = within(tableRegion).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(tableRegion).getByText('TRX0001')).toBeInTheDocument();
    expect(
      within(tableRegion).getAllByRole('button', { name: /Salin Struk WA/i }),
    ).toHaveLength(1);
    expect(
      within(tableRegion).getByText('Stok dipulihkan'),
    ).toBeInTheDocument();

    await user.click(
      within(tableRegion).getByRole('button', { name: /Salin Struk WA/i }),
    );
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });

    await user.click(
      within(tableRegion).getByRole('button', { name: /Batalkan/i }),
    );

    const voidDialog = await screen.findByRole('dialog', {
      name: /Batalkan Transaksi/i,
    });
    expect(
      within(voidDialog).getByText(/TRX0001 • 24 Nov 2026 • Budi Santoso/),
    ).toBeInTheDocument();
    expect(within(voidDialog).getByText(/\+3,10 kg/)).toBeInTheDocument();

    await user.click(
      within(voidDialog).getByRole('button', { name: /Batalkan Transaksi/i }),
    );
    expect(
      within(voidDialog).getByText(/Alasan pembatalan wajib diisi\./i),
    ).toBeInTheDocument();
    expect(voidTransaction).not.toHaveBeenCalled();

    await user.type(
      within(voidDialog).getByLabelText(/Alasan Pembatalan/i),
      'Salah timbang',
    );
    await user.click(
      within(voidDialog).getByRole('button', { name: /Batalkan Transaksi/i }),
    );

    await waitFor(() => {
      expect(voidTransaction).toHaveBeenCalledWith('tx-1', {
        alasan_pembatalan: 'Salah timbang',
      });
    });

    expect(
      screen.getByText(/Stok tersedia: 30,00 kg • 80 ekor/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Daftar Transaksi' }),
      ).toHaveFocus();
    });
  });

  it('omits createdAt time in WA receipt for backdated transactions and keeps it for same-day entries', async () => {
    const { user, writeText } = setupUserWithClipboard();
    const backdatedTx: TransactionRecord = {
      ...completedTx,
      id: 'tx-backdated',
      id_transaksi: 'TRX0099',
      tanggal_transaksi: '2026-11-22',
      waktu_dicatat: '2026-11-24T10:30:00+07:00',
    };
    vi.mocked(fetchTransactions).mockResolvedValueOnce({
      transaksi: [completedTx, backdatedTx],
      ringkasan: {
        jumlah_selesai: 2,
        total_rp: 279000,
        total_berat_kg: 6.2,
        total_ekor: 14,
      },
      paginasi: { halaman: 1, batas: 20, total: 2, total_halaman: 1 },
    });

    openTransactionsPage();
    const tableRegion = await screen.findByRole('region', {
      name: /Daftar Transaksi/i,
    });
    const copyButtons = within(tableRegion).getAllByRole('button', {
      name: /Salin Struk WA/i,
    });

    await user.click(copyButtons[0]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('24 Nov 2026 • 10.30 WIB');

    await user.click(copyButtons[1]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]?.[0]).toContain('\n22 Nov 2026\n');
    expect(writeText.mock.calls[1]?.[0]).not.toContain('10.30 WIB');
  });

  it('supports filters, error/retry, empty state, and ?action=create focus', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchTransactions)
      .mockRejectedValueOnce(new Error('Network fail'))
      .mockResolvedValue({
        transaksi: [],
        ringkasan: {
          jumlah_selesai: 0,
          total_rp: 0,
          total_berat_kg: 0,
          total_ekor: 0,
        },
        paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
      });

    openTransactionsPage('?action=create');

    expect(
      await screen.findByText(/Data belum dapat dimuat/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tanggal Transaksi$/i)).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(await screen.findByText(/Belum ada transaksi/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Filter metode pengambilan/i),
      'cod',
    );
    await user.selectOptions(
      screen.getByLabelText(/Filter status transaksi/i),
      'selesai',
    );

    await waitFor(() => {
      expect(fetchTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          metode_pengambilan: 'cod',
          status: 'selesai',
          halaman: 1,
          batas: 20,
        }),
        expect.any(AbortSignal),
      );
    });

    vi.mocked(downloadCsvExport).mockResolvedValue('transaksi.csv');
    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('transactions', {
        tanggal_mulai: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        tanggal_akhir: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        metode_pengambilan: 'cod',
        status: 'selesai',
      }),
    );
  });

  it('shows Data contoh badge and notice only when synthetic transactions are listed', async () => {
    const first = openTransactionsPage();
    await screen.findAllByText('Budi Santoso');
    expect(screen.queryByText('Data contoh')).not.toBeInTheDocument();
    first.unmount();

    vi.mocked(fetchTransactions).mockResolvedValue({
      transaksi: [{ ...completedTx, sumber_data: 'sintetis' }],
      ringkasan: {
        jumlah_selesai: 1,
        total_rp: completedTx.total_rp,
        total_berat_kg: completedTx.berat_kg,
        total_ekor: completedTx.jumlah_ekor,
      },
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
    });
    openTransactionsPage();
    expect(
      await screen.findByText(
        /Daftar transaksi di bawah memuat data contoh \(sintetis\)/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Data contoh').length).toBeGreaterThanOrEqual(1);
  });

  it('shows synthetic notice when server reports mengandung_data_contoh across pages even if current page rows are sistem', async () => {
    vi.mocked(fetchTransactions).mockResolvedValue({
      transaksi: [completedTx],
      ringkasan: {
        jumlah_selesai: 2,
        total_rp: completedTx.total_rp * 2,
        total_berat_kg: completedTx.berat_kg * 2,
        total_ekor: completedTx.jumlah_ekor * 2,
      },
      paginasi: { halaman: 1, batas: 20, total: 25, total_halaman: 2 },
      mengandung_data_contoh: true,
    });
    openTransactionsPage();
    expect(
      await screen.findByText(
        /Daftar transaksi di bawah memuat data contoh \(sintetis\)/i,
      ),
    ).toBeInTheDocument();
  });
});
