import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  describeProductError,
  updateAdminProduct,
  type AdminProduct,
} from '@/api/product';
import gurameFallback from '@/assets/gurame-fallback.jpg';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  buildWhatsappOrderMessage,
  buildWhatsappUrl,
  formatCalendarDate,
  formatDecimalInput,
  formatKg,
  formatRupiah,
  hasMoreThanTwoDecimals,
  isValidHttpUrl,
  normalizeDecimalDisplay,
  normalizeWhatsappInput,
  parseDecimalInput,
  parseDecimalToHundredths,
} from '@/lib/format';

interface ProductFormValues {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: string;
  rata_ikan_per_kg: string;
  minimal_pemesanan_kg: string;
  batas_stok_menipis_kg: string;
  url_foto: string;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
}

function toFormValues(product: AdminProduct): ProductFormValues {
  return {
    nama_produk: product.nama_produk,
    deskripsi: product.deskripsi,
    harga_per_kg_rp: String(product.harga_per_kg_rp),
    rata_ikan_per_kg: formatDecimalInput(product.rata_ikan_per_kg),
    minimal_pemesanan_kg: formatDecimalInput(product.minimal_pemesanan_kg),
    batas_stok_menipis_kg: formatDecimalInput(product.batas_stok_menipis_kg),
    url_foto: product.url_foto ?? '',
    nomor_whatsapp: product.nomor_whatsapp,
    alamat: product.alamat,
    jam_operasional: product.jam_operasional,
  };
}

function validateForm(values: ProductFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!values.nama_produk.trim()) {
    errors.nama_produk = 'Nama produk wajib diisi.';
  } else if (values.nama_produk.trim().length > 120) {
    errors.nama_produk = 'Nama produk maksimal 120 karakter.';
  }

  if (values.deskripsi.trim().length > 2000) {
    errors.deskripsi = 'Deskripsi produk maksimal 2000 karakter.';
  }

  const trimmedPrice = values.harga_per_kg_rp.trim();
  const price = /^\d+$/.test(trimmedPrice) ? Number(trimmedPrice) : Number.NaN;
  if (!Number.isSafeInteger(price) || price <= 0) {
    errors.harga_per_kg_rp =
      'Harga per kilogram harus berupa angka bulat positif.';
  } else if (price > 1_000_000_000) {
    errors.harga_per_kg_rp = 'Harga per kilogram melebihi batas maksimum.';
  }

  if (hasMoreThanTwoDecimals(values.rata_ikan_per_kg)) {
    errors.rata_ikan_per_kg =
      'Rata-rata ikan per kg maksimal 2 angka di belakang koma.';
  } else {
    const avgFishHundredths = parseDecimalToHundredths(values.rata_ikan_per_kg);
    const avgFish = avgFishHundredths / 100;
    if (!Number.isFinite(avgFish) || avgFish < 0.01) {
      errors.rata_ikan_per_kg = 'Rata-rata ikan per kg minimal 0,01 ekor/kg.';
    } else if (avgFish > 999.99) {
      errors.rata_ikan_per_kg =
        'Rata-rata ikan per kg maksimal 999,99 ekor/kg.';
    }
  }

  if (hasMoreThanTwoDecimals(values.minimal_pemesanan_kg)) {
    errors.minimal_pemesanan_kg =
      'Minimal pemesanan maksimal 2 angka di belakang koma.';
  } else {
    const minOrderHundredths = parseDecimalToHundredths(
      values.minimal_pemesanan_kg,
    );
    const minOrder = minOrderHundredths / 100;
    if (!Number.isFinite(minOrder) || minOrder < 0.01) {
      errors.minimal_pemesanan_kg = 'Minimal pemesanan minimal 0,01 kg.';
    } else if (minOrder > 9999.99) {
      errors.minimal_pemesanan_kg = 'Minimal pemesanan maksimal 9.999,99 kg.';
    }
  }

  if (hasMoreThanTwoDecimals(values.batas_stok_menipis_kg)) {
    errors.batas_stok_menipis_kg =
      'Batas stok menipis maksimal 2 angka di belakang koma.';
  } else {
    const thresholdHundredths = parseDecimalToHundredths(
      values.batas_stok_menipis_kg,
    );
    const threshold = thresholdHundredths / 100;
    if (!Number.isFinite(threshold) || threshold < 0) {
      errors.batas_stok_menipis_kg = 'Batas stok menipis minimal 0 kg.';
    } else if (threshold > 99999999.99) {
      errors.batas_stok_menipis_kg =
        'Batas stok menipis melebihi batas maksimum.';
    }
  }

  const trimmedImage = values.url_foto.trim();
  if (trimmedImage) {
    if (trimmedImage.length > 2048) {
      errors.url_foto = 'URL foto maksimal 2048 karakter.';
    } else if (!isValidHttpUrl(trimmedImage)) {
      errors.url_foto =
        'Masukkan URL foto http/https yang valid atau kosongkan.';
    }
  }

  const normalizedWa = normalizeWhatsappInput(values.nomor_whatsapp);
  if (!/^62[0-9]{7,13}$/.test(normalizedWa)) {
    errors.nomor_whatsapp =
      'Nomor WhatsApp harus valid (contoh: 6281234567890 atau 081234567890).';
  }

  if (values.alamat.trim().length > 500) {
    errors.alamat = 'Alamat toko maksimal 500 karakter.';
  }

  if (values.jam_operasional.trim().length > 200) {
    errors.jam_operasional = 'Jam operasional maksimal 200 karakter.';
  }

  return errors;
}

export function ProductSettingsPage() {
  const {
    product,
    loading,
    error: loadError,
    reload,
    setProduct,
  } = useAdminProduct();
  const [draft, setDraft] = useState<ProductFormValues | null>(null);
  const form = useMemo(
    () => draft ?? (product ? toFormValues(product) : null),
    [draft, product],
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const errorAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (formError) {
      errorAlertRef.current?.focus();
    }
  }, [formError, errorCount]);

  const previewValues = useMemo(() => {
    const price = Number(
      form?.harga_per_kg_rp.trim() ?? product?.harga_per_kg_rp ?? 47500,
    );
    const avgFish = form
      ? parseDecimalInput(form.rata_ikan_per_kg)
      : (product?.rata_ikan_per_kg ?? 3.9);
    const safePrice =
      Number.isFinite(price) && price > 0 ? Math.round(price) : 0;
    const safeAvgFish = Number.isFinite(avgFish) && avgFish > 0 ? avgFish : 3.9;
    const sampleWeight = 3;
    const name = form?.nama_produk.trim() || 'Ikan Gurame Segar';
    const description =
      form?.deskripsi.trim() || 'Deskripsi produk akan tampil di sini.';
    const waDigits = normalizeWhatsappInput(
      form?.nomor_whatsapp ?? product?.nomor_whatsapp ?? '',
    );
    const waValid = /^62[0-9]{7,13}$/.test(waDigits);
    const waMessage = buildWhatsappOrderMessage({
      productName: name,
      weightKg: sampleWeight,
      pricePerKgIdr: safePrice,
      avgFishPerKg: safeAvgFish,
      pickupLabel: 'COD (Bayar di Tempat)',
      customerName: 'Budi',
    });
    const waUrl = waValid ? (buildWhatsappUrl(waDigits, waMessage) ?? '') : '';

    return {
      name,
      description,
      safePrice,
      waValid,
      waMessage,
      waUrl,
    };
  }, [form, product]);

  function updateField<K extends keyof ProductFormValues>(
    key: K,
    value: ProductFormValues[K],
  ) {
    setDraft((prev) => {
      const base = prev ?? (product ? toFormValues(product) : null);
      return base ? { ...base, [key]: value } : null;
    });
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (formError) setFormError(null);
  }

  function normalizeDecimalField(
    key: 'rata_ikan_per_kg' | 'minimal_pemesanan_kg' | 'batas_stok_menipis_kg',
  ) {
    setDraft((prev) => {
      const base = prev ?? (product ? toFormValues(product) : null);
      if (!base) return null;
      const normalized = normalizeDecimalDisplay(base[key]);
      if (normalized === base[key]) return prev;
      return { ...base, [key]: normalized };
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || submitting.current) return;

    const normalizedForm: ProductFormValues = {
      ...form,
      rata_ikan_per_kg: normalizeDecimalDisplay(form.rata_ikan_per_kg),
      minimal_pemesanan_kg: normalizeDecimalDisplay(form.minimal_pemesanan_kg),
      batas_stok_menipis_kg: normalizeDecimalDisplay(
        form.batas_stok_menipis_kg,
      ),
    };
    if (
      normalizedForm.rata_ikan_per_kg !== form.rata_ikan_per_kg ||
      normalizedForm.minimal_pemesanan_kg !== form.minimal_pemesanan_kg ||
      normalizedForm.batas_stok_menipis_kg !== form.batas_stok_menipis_kg
    ) {
      setDraft(normalizedForm);
    }

    const errors = validateForm(normalizedForm);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Periksa kembali data yang Anda masukkan.');
      setErrorCount((c) => c + 1);
      return;
    }

    submitting.current = true;
    setSaving(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const result = await updateAdminProduct({
        nama_produk: normalizedForm.nama_produk.trim(),
        deskripsi: normalizedForm.deskripsi.trim(),
        harga_per_kg_rp: Math.round(
          Number(normalizedForm.harga_per_kg_rp.trim()),
        ),
        rata_ikan_per_kg:
          parseDecimalToHundredths(normalizedForm.rata_ikan_per_kg) / 100,
        minimal_pemesanan_kg:
          parseDecimalToHundredths(normalizedForm.minimal_pemesanan_kg) / 100,
        batas_stok_menipis_kg:
          parseDecimalToHundredths(normalizedForm.batas_stok_menipis_kg) / 100,
        url_foto: normalizedForm.url_foto.trim() || null,
        nomor_whatsapp: normalizedForm.nomor_whatsapp.trim(),
        alamat: normalizedForm.alamat.trim(),
        jam_operasional: normalizedForm.jam_operasional.trim(),
      });
      setProduct(result.produk);
      setDraft(null);
      setFailedImageUrl(null);
      toast.success(result.message);
    } catch (failure) {
      const described = describeProductError(failure);
      setFormError(described.message);
      setErrorCount((c) => c + 1);
      setFieldErrors(described.fields);
      toast.error(described.message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (loading && !form) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memuat pengaturan produk dan toko…
      </div>
    );
  }

  if (loadError && !form) {
    return (
      <Alert variant="warning" className="items-center justify-between">
        <span>{loadError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={() => {
            void reload();
          }}
        >
          Coba lagi
        </Button>
      </Alert>
    );
  }

  if (!form || !product) {
    return null;
  }

  const trimmedImageUrl = form.url_foto.trim();
  const hasValidPreviewImage = isValidHttpUrl(trimmedImageUrl);
  const previewImageSrc =
    hasValidPreviewImage && trimmedImageUrl !== failedImageUrl
      ? trimmedImageUrl
      : gurameFallback;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="grid gap-6"
      aria-busy={saving}
    >
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
            Produk &amp; toko
          </h1>
          <SyntheticDataBadge sumberData={product.sumber_data} />
        </div>
        <p className="text-sm leading-[1.6] text-muted-foreground">
          Informasi ini tampil di halaman pelanggan dan pesan WhatsApp.
          {product.tanggal_update && (
            <>
              {' '}
              Terakhir diperbarui{' '}
              <span className="font-mono">
                {formatCalendarDate(product.tanggal_update)}
              </span>
              .
            </>
          )}
        </p>
      </div>

      {product.sumber_data === 'sintetis' && (
        <SyntheticDataNotice description="Pengaturan produk dan nomor WhatsApp saat ini menggunakan data contoh (sintetis), bukan data asli UMKM. Simpan pembaruan untuk menggantinya dengan data usaha Anda." />
      )}

      {formError && (
        <Alert ref={errorAlertRef} tabIndex={-1} variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </Alert>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Informasi Produk Gurame</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nama_produk">Nama Produk</Label>
                <Input
                  id="nama_produk"
                  name="nama_produk"
                  required
                  maxLength={120}
                  value={form.nama_produk}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.nama_produk}
                  aria-describedby={
                    fieldErrors.nama_produk ? 'nama_produk-error' : undefined
                  }
                  onChange={(e) => updateField('nama_produk', e.target.value)}
                />
                {fieldErrors.nama_produk && (
                  <p
                    id="nama_produk-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.nama_produk}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="deskripsi">
                  Deskripsi Produk{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Textarea
                  id="deskripsi"
                  name="deskripsi"
                  rows={3}
                  maxLength={2000}
                  value={form.deskripsi}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.deskripsi}
                  aria-describedby={
                    fieldErrors.deskripsi ? 'deskripsi-error' : undefined
                  }
                  onChange={(e) => updateField('deskripsi', e.target.value)}
                />
                {fieldErrors.deskripsi && (
                  <p
                    id="deskripsi-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.deskripsi}
                  </p>
                )}
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="harga_per_kg_rp">Harga per Kilogram</Label>
                  <UnitInput
                    id="harga_per_kg_rp"
                    name="harga_per_kg_rp"
                    type="text"
                    inputMode="numeric"
                    required
                    unit="Rp"
                    value={form.harga_per_kg_rp}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.harga_per_kg_rp}
                    aria-describedby={
                      fieldErrors.harga_per_kg_rp
                        ? 'harga_per_kg_rp-error'
                        : undefined
                    }
                    onChange={(e) =>
                      updateField('harga_per_kg_rp', e.target.value)
                    }
                  />
                  {fieldErrors.harga_per_kg_rp && (
                    <p
                      id="harga_per_kg_rp-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.harga_per_kg_rp}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="rata_ikan_per_kg">
                    Rata-rata Ikan per Kg
                  </Label>
                  <UnitInput
                    id="rata_ikan_per_kg"
                    name="rata_ikan_per_kg"
                    type="text"
                    inputMode="decimal"
                    placeholder="3,90"
                    required
                    unit="ekor/kg"
                    value={form.rata_ikan_per_kg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.rata_ikan_per_kg}
                    aria-describedby={
                      fieldErrors.rata_ikan_per_kg
                        ? 'rata_ikan_per_kg-error'
                        : undefined
                    }
                    onBlur={() => normalizeDecimalField('rata_ikan_per_kg')}
                    onChange={(e) =>
                      updateField('rata_ikan_per_kg', e.target.value)
                    }
                  />
                  {fieldErrors.rata_ikan_per_kg && (
                    <p
                      id="rata_ikan_per_kg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.rata_ikan_per_kg}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="minimal_pemesanan_kg">
                    Minimal Pemesanan
                  </Label>
                  <UnitInput
                    id="minimal_pemesanan_kg"
                    name="minimal_pemesanan_kg"
                    type="text"
                    inputMode="decimal"
                    placeholder="1,00"
                    required
                    unit="kg"
                    value={form.minimal_pemesanan_kg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.minimal_pemesanan_kg}
                    aria-describedby={
                      fieldErrors.minimal_pemesanan_kg
                        ? 'minimal_pemesanan_kg-error'
                        : undefined
                    }
                    onBlur={() => normalizeDecimalField('minimal_pemesanan_kg')}
                    onChange={(e) =>
                      updateField('minimal_pemesanan_kg', e.target.value)
                    }
                  />
                  {fieldErrors.minimal_pemesanan_kg && (
                    <p
                      id="minimal_pemesanan_kg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.minimal_pemesanan_kg}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="batas_stok_menipis_kg">
                    Batas Stok Menipis
                  </Label>
                  <UnitInput
                    id="batas_stok_menipis_kg"
                    name="batas_stok_menipis_kg"
                    type="text"
                    inputMode="decimal"
                    placeholder="10,00"
                    required
                    unit="kg"
                    value={form.batas_stok_menipis_kg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.batas_stok_menipis_kg}
                    aria-describedby={
                      fieldErrors.batas_stok_menipis_kg
                        ? 'batas_stok_menipis_kg-error'
                        : undefined
                    }
                    onBlur={() =>
                      normalizeDecimalField('batas_stok_menipis_kg')
                    }
                    onChange={(e) =>
                      updateField('batas_stok_menipis_kg', e.target.value)
                    }
                  />
                  {fieldErrors.batas_stok_menipis_kg && (
                    <p
                      id="batas_stok_menipis_kg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.batas_stok_menipis_kg}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="url_foto">
                  URL Foto Produk{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="url_foto"
                  name="url_foto"
                  type="url"
                  maxLength={2048}
                  placeholder="Foto bawaan aktif"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={form.url_foto}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.url_foto}
                  aria-describedby={[
                    'url_foto-hint',
                    fieldErrors.url_foto ? 'url_foto-error' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onChange={(e) => {
                    setFailedImageUrl(null);
                    updateField('url_foto', e.target.value);
                  }}
                />
                {fieldErrors.url_foto && (
                  <p
                    id="url_foto-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.url_foto}
                  </p>
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setFailedImageUrl(null);
                  updateField('url_foto', '');
                }}
              >
                Gunakan foto bawaan
              </Button>
              <p
                id="url_foto-hint"
                className="text-[13px] leading-[1.6] text-muted-foreground"
              >
                Foto bawaan ditampilkan jika URL kosong atau gagal dimuat.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kontak WhatsApp &amp; Informasi Toko</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nomor_whatsapp">Nomor WhatsApp Tujuan</Label>
                <Input
                  id="nomor_whatsapp"
                  name="nomor_whatsapp"
                  type="tel"
                  inputMode="tel"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="font-mono"
                  value={form.nomor_whatsapp}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.nomor_whatsapp}
                  aria-describedby={
                    fieldErrors.nomor_whatsapp
                      ? 'nomor_whatsapp-error'
                      : undefined
                  }
                  onChange={(e) =>
                    updateField('nomor_whatsapp', e.target.value)
                  }
                />
                {fieldErrors.nomor_whatsapp && (
                  <p
                    id="nomor_whatsapp-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.nomor_whatsapp}
                  </p>
                )}
              </div>

              {previewValues.waValid ? (
                <Button variant="outline" asChild>
                  <a
                    href={previewValues.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ArrowUpRight aria-hidden="true" />
                    Tes Buka Link WA
                  </a>
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled>
                  <ArrowUpRight aria-hidden="true" />
                  Tes Buka Link WA
                </Button>
              )}

              <div className="grid gap-2">
                <Label htmlFor="alamat">
                  Alamat Toko / Kolam{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="alamat"
                  name="alamat"
                  maxLength={500}
                  value={form.alamat}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.alamat}
                  aria-describedby={
                    fieldErrors.alamat ? 'alamat-error' : undefined
                  }
                  onChange={(e) => updateField('alamat', e.target.value)}
                />
                {fieldErrors.alamat && (
                  <p id="alamat-error" className="text-[13px] text-destructive">
                    {fieldErrors.alamat}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="jam_operasional">
                  Jam Operasional{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="jam_operasional"
                  name="jam_operasional"
                  maxLength={200}
                  className="font-mono"
                  value={form.jam_operasional}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.jam_operasional}
                  aria-describedby={
                    fieldErrors.jam_operasional
                      ? 'jam_operasional-error'
                      : undefined
                  }
                  onChange={(e) =>
                    updateField('jam_operasional', e.target.value)
                  }
                />
                {fieldErrors.jam_operasional && (
                  <p
                    id="jam_operasional-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.jam_operasional}
                  </p>
                )}
              </div>
            </div>
          </Card>
        </div>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Pratinjau Toko</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <img
                src={previewImageSrc}
                alt={`Pratinjau foto ${previewValues.name}`}
                width={800}
                height={600}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (hasValidPreviewImage) setFailedImageUrl(trimmedImageUrl);
                }}
                className="h-[220px] w-full rounded-[var(--radius-control)] object-cover"
              />
              <h3 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
                {previewValues.name}
              </h3>
              <p className="font-mono text-[23px] font-semibold">
                {formatRupiah(previewValues.safePrice)} / kg
              </p>
              <Badge
                variant={product.saldo_kg > 0 ? 'masuk' : 'neutral'}
                className="font-mono"
              >
                {product.saldo_kg > 0
                  ? `${formatKg(product.saldo_kg)} kg tersedia`
                  : 'Stok sedang kosong'}
              </Badge>
              <p className="text-[13px] leading-[1.6] whitespace-pre-line text-muted-foreground">
                {previewValues.description}
              </p>
              <Button
                type="button"
                className="w-full cursor-not-allowed opacity-90"
                aria-disabled="true"
                onClick={(e) => e.preventDefault()}
              >
                Hitung &amp; Pesan Sekarang
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pratinjau Pesan WhatsApp</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="rounded-[var(--radius-control)] bg-muted p-4">
                <pre className="m-0 font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-foreground">
                  {previewValues.waMessage}
                </pre>
              </div>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                Pesan berisi estimasi. Harga akhir mengikuti berat aktual.
              </p>
            </div>
          </Card>
        </div>
      </div>

      <Card className="flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <p className="text-[13px] leading-[1.6] text-muted-foreground">
          Perubahan berlaku setelah disimpan.
        </p>
        <Button type="submit" disabled={saving}>
          {saving ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Check aria-hidden="true" />
          )}
          {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
        </Button>
      </Card>
    </form>
  );
}
