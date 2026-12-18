import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadSyntheticDatasetFromDir,
  seedSynthetic,
} from '../src/services/seed-synthetic.js';

const tempDirs: string[] = [];

async function writeFixtureDir(files: {
  produkToko?: string;
  panen?: string;
  transaksi?: string;
  mutasiStok?: string;
}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'gurame-synthetic-test-'));
  tempDirs.push(dir);

  const defaultProduk = [
    'nama_produk,deskripsi,harga_per_kg_rp,rata_ikan_per_kg,minimal_pemesanan_kg,batas_stok_menipis_kg,nomor_whatsapp,alamat,jam_operasional,tanggal_update,sumber_data,ref_sumber',
    'Ikan Gurame Segar,Gurame konsumsi,47500,3.9,1.00,10.00,6281234567890,Jombang,07.00-17.00,2026-12-23,sintetis,contoh',
  ].join('\n');

  const defaultPanen = [
    'id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data',
    'PN001,2026-01-10,Kolam 1,100,25.00,,sintetis',
  ].join('\n');

  const defaultTransaksi = [
    'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
    'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,45000,225000,lokasi,selesai,,,,sintetis',
  ].join('\n');

  const defaultMutasi = [
    'id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data',
    'MS0001,2026-01-10T06:30:00+07:00,masuk,20.00,80,20.00,80,PN001,Sortir panen,Pemilik,sintetis',
    'MS0002,2026-01-11T08:00:00+07:00,terjual,-5.00,-20,15.00,60,TRX0001,,Pemilik,sintetis',
  ].join('\n');

  await Promise.all([
    writeFile(
      join(dir, 'produk_toko.csv'),
      files.produkToko ?? defaultProduk,
      'utf8',
    ),
    writeFile(join(dir, 'panen.csv'), files.panen ?? defaultPanen, 'utf8'),
    writeFile(
      join(dir, 'transaksi.csv'),
      files.transaksi ?? defaultTransaksi,
      'utf8',
    ),
    writeFile(
      join(dir, 'mutasi_stok.csv'),
      files.mutasiStok ?? defaultMutasi,
      'utf8',
    ),
  ]);

  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('synthetic CSV dataset loader & validation', () => {
  it('loads and validates the repository data/sintetis/ dataset', async () => {
    const dataset = await loadSyntheticDatasetFromDir();

    expect(dataset.product.nama_produk).toBe('Ikan Gurame Segar');
    expect(dataset.product.harga_per_kg_rp).toBe(47500);
    expect(dataset.product.sumber_data).toBe('sintetis');
    expect(dataset.harvests).toHaveLength(33);
    expect(dataset.transactions).toHaveLength(276);
    expect(
      dataset.transactions.filter((tx) => tx.status === 'dibatalkan'),
    ).toHaveLength(7);
    expect(dataset.inventoryMovements).toHaveLength(324);
    expect(dataset.finalStock).toEqual({
      saldo_kg: '23.02',
      saldo_ekor: 86,
    });
  });

  it('rejects running balance mismatches in mutasi_stok.csv', async () => {
    const dir = await writeFixtureDir({
      mutasiStok: [
        'id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data',
        'MS0001,2026-01-10T06:30:00+07:00,masuk,20.00,80,20.00,80,PN001,Sortir panen,Pemilik,sintetis',
        'MS0002,2026-01-11T08:00:00+07:00,terjual,-5.00,-20,14.00,60,TRX0001,,Pemilik,sintetis',
      ].join('\n'),
    });

    await expect(loadSyntheticDatasetFromDir(dir)).rejects.toThrow(
      /Saldo berjalan tidak cocok/,
    );
  });

  it('rejects restock exceeding referenced harvest totals', async () => {
    const dir = await writeFixtureDir({
      mutasiStok: [
        'id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data',
        'MS0001,2026-01-10T06:30:00+07:00,masuk,26.00,80,26.00,80,PN001,Sortir panen,Pemilik,sintetis',
        'MS0002,2026-01-11T08:00:00+07:00,terjual,-5.00,-20,21.00,60,TRX0001,,Pemilik,sintetis',
      ].join('\n'),
    });

    await expect(loadSyntheticDatasetFromDir(dir)).rejects.toThrow(
      /melebihi hasil panen/,
    );
  });

  it('rejects total_rp rounding mismatch in transaksi.csv', async () => {
    const dir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,45000,220000,lokasi,selesai,,,,sintetis',
      ].join('\n'),
    });

    await expect(loadSyntheticDatasetFromDir(dir)).rejects.toThrow(
      /total_rp tidak sesuai/,
    );
  });

  it('rejects missing void details or missing batal_transaksi movement for voided transactions', async () => {
    const missingDetailsDir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,45000,225000,lokasi,dibatalkan,,,,sintetis',
      ].join('\n'),
    });

    await expect(
      loadSyntheticDatasetFromDir(missingDetailsDir),
    ).rejects.toThrow(/alasan_pembatalan/);

    const missingVoidMoveDir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,45000,225000,lokasi,dibatalkan,Salah catat,2026-01-11T09:00:00+07:00,,sintetis',
      ].join('\n'),
    });

    await expect(
      loadSyntheticDatasetFromDir(missingVoidMoveDir),
    ).rejects.toThrow(/batal_transaksi/);
  });

  it('blocks --reset when NODE_ENV is production (case-insensitive), unset, or targeting a remote DB host', async () => {
    await expect(
      seedSynthetic({} as Pool, {
        reset: true,
        nodeEnv: 'production',
      }),
    ).rejects.toThrow(/diblokir pada NODE_ENV=production/);

    await expect(
      seedSynthetic({} as Pool, {
        reset: true,
        nodeEnv: ' PRODUCTION ',
      }),
    ).rejects.toThrow(/diblokir pada NODE_ENV=production/);

    await expect(
      seedSynthetic({} as Pool, {
        reset: true,
        nodeEnv: '',
      }),
    ).rejects.toThrow(/bukan development atau test/);

    await expect(
      seedSynthetic({} as Pool, {
        reset: true,
        nodeEnv: 'development',
        databaseUrl:
          'postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/neondb',
      }),
    ).rejects.toThrow(/host database non-lokal/);
  });

  it('rejects non-sintetis sumber_data, rollover timestamps, inverted void timestamps, unbounded price, and prototype CSV headers', async () => {
    const nonSyntheticDir = await writeFixtureDir({
      panen: [
        'id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data',
        'PN001,2026-01-10,Kolam 1,100,25.00,,sistem',
      ].join('\n'),
    });
    await expect(loadSyntheticDatasetFromDir(nonSyntheticDir)).rejects.toThrow(
      /wajib "sintetis"/,
    );

    const rolloverTsDir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-02-28,2026-02-30T08:00:00+07:00,Pembeli 01,5.00,20,45000,225000,lokasi,selesai,,,,sintetis',
      ].join('\n'),
    });
    await expect(loadSyntheticDatasetFromDir(rolloverTsDir)).rejects.toThrow(
      /Tanggal kalender CSV tidak valid/,
    );

    const invertedVoidDir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,45000,225000,lokasi,dibatalkan,Salah catat,2026-01-11T07:00:00+07:00,,sintetis',
      ].join('\n'),
    });
    await expect(loadSyntheticDatasetFromDir(invertedVoidDir)).rejects.toThrow(
      /lebih awal dari waktu pencatatan/,
    );

    const hugePriceDir = await writeFixtureDir({
      transaksi: [
        'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
        'TRX0001,2026-01-11,2026-01-11T08:00:00+07:00,Pembeli 01,5.00,20,2000000000,10000000000,lokasi,selesai,,,,sintetis',
      ].join('\n'),
    });
    await expect(loadSyntheticDatasetFromDir(hugePriceDir)).rejects.toThrow(
      /harus <= 1000000000/,
    );

    const protoHeaderDir = await writeFixtureDir({
      panen: [
        'id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data,__proto__',
        'PN001,2026-01-10,Kolam 1,100,25.00,,sintetis,x',
      ].join('\n'),
    });
    await expect(loadSyntheticDatasetFromDir(protoHeaderDir)).rejects.toThrow(
      /header terlarang/,
    );
  });
});
