import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  ChevronDown,
  CircleAlert,
  Clock,
  Fish,
  Info,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Scale,
  Truck,
} from 'lucide-react';
import type { PublicProduct } from '@/api/product';
import gurameFallback480Avif from '@/assets/gurame-fallback-480.avif';
import gurameFallback800Avif from '@/assets/gurame-fallback-800.avif';
import gurameFallback from '@/assets/gurame-fallback.jpg';
import { CustomerChatWidget } from '@/components/customer-chat-widget';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import { ThemeToggle } from '@/components/theme-toggle';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePublicProduct } from '@/hooks/use-public-product';
import {
  buildWhatsappOrderMessage,
  buildWhatsappStockInquiryMessage,
  buildWhatsappUrl,
  calculateCashInflowIdr,
  formatFishRange,
  formatKg,
  formatRupiah,
  isValidHttpUrl,
  numberToHundredths,
} from '@/lib/format';
import { setRobotsMeta, syncStorefrontHead } from '@/lib/seo';
import {
  STOREFRONT_HIGHLIGHTS,
  STOREFRONT_SERVICE_AREAS,
  buildStorefrontFaqs,
} from '@/lib/seo-content';
import {
  MAX_CUSTOMER_NAME_LENGTH,
  QUICK_PICK_KG,
  STOREFRONT_PICKUP_OPTIONS,
  evaluateOrderWeight,
  formatWeightInput,
  getDefaultOrderWeightInput,
  getStorefrontPickupOption,
  type StorefrontPickupMethod,
} from '@/lib/storefront';
import { cn } from '@/lib/utils';

const ORDER_STEPS = [
  {
    title: 'Hitung estimasi',
    description:
      'Masukkan berat yang diinginkan untuk melihat perkiraan harga dan jumlah ikan.',
  },
  {
    title: 'Kirim pesan WhatsApp',
    description:
      'Detail pesanan terisi otomatis, tinggal kirim ke admin lewat WhatsApp.',
  },
  {
    title: 'Ditimbang & dikonfirmasi',
    description:
      'Total akhir mengikuti berat aktual saat ikan ditimbang dan dikemas.',
  },
];

function formatFishPerKg(avgFishPerKg: number): string {
  return avgFishPerKg.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

function StorefrontHeader() {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-[var(--radius-control)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground"
          >
            <Fish className="size-5" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">
            Usaha Gurame
          </span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}

function StorefrontFooter({ product }: { product: PublicProduct | null }) {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 pt-8 pb-24 sm:px-8 sm:pb-8">
        <div className="grid gap-4">
          <p className="text-[15px] font-semibold">Usaha Gurame</p>
          {product && (product.alamat || product.jam_operasional) && (
            <dl className="grid gap-3 text-[13px] leading-[1.6]">
              {product.alamat && (
                <div className="flex items-start gap-3">
                  <MapPin
                    className="mt-0.5 size-[18px] shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="font-medium text-foreground">Alamat</dt>
                    <dd className="text-muted-foreground">{product.alamat}</dd>
                  </div>
                </div>
              )}
              {product.jam_operasional && (
                <div className="flex items-start gap-3">
                  <Clock
                    className="mt-0.5 size-[18px] shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="font-medium text-foreground">
                      Jam operasional
                    </dt>
                    <dd className="font-mono text-muted-foreground">
                      {product.jam_operasional}
                    </dd>
                  </div>
                </div>
              )}
            </dl>
          )}
        </div>
      </div>
    </footer>
  );
}

function ProductHero({ product }: { product: PublicProduct }) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const safeImageUrl =
    product.url_foto && isValidHttpUrl(product.url_foto)
      ? product.url_foto
      : null;
  const activeRemoteImageUrl =
    safeImageUrl && safeImageUrl !== failedImageUrl ? safeImageUrl : null;
  const inStock = numberToHundredths(product.saldo_kg) > 0;
  const stockLabel = inStock
    ? `Stok tersedia: ${formatKg(product.saldo_kg)} kg`
    : 'Stok sedang kosong';

  return (
    <section aria-labelledby="storefront-product-name" className="grid gap-6">
      <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-muted">
        {activeRemoteImageUrl ? (
          <img
            src={activeRemoteImageUrl}
            alt={`Foto ${product.nama_produk}`}
            width={800}
            height={600}
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            onError={() => {
              if (product.url_foto) setFailedImageUrl(product.url_foto);
            }}
            className="aspect-[4/3] w-full object-cover"
          />
        ) : (
          <picture>
            <source
              type="image/avif"
              srcSet={`${gurameFallback480Avif} 480w, ${gurameFallback800Avif} 800w`}
              sizes="(max-width: 1023px) calc(100vw - 40px), 560px"
            />
            <img
              src={gurameFallback}
              alt={`Foto ${product.nama_produk}`}
              width={800}
              height={600}
              decoding="async"
              fetchPriority="high"
              className="aspect-[4/3] w-full object-cover"
            />
          </picture>
        )}
      </div>

      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={inStock ? 'masuk' : 'neutral'} className="font-mono">
            <span
              aria-hidden="true"
              className={cn(
                'size-2 rounded-full',
                inStock ? 'bg-masuk-text' : 'bg-muted-foreground',
              )}
            />
            {stockLabel}
          </Badge>
          <Badge variant="neutral" className="font-mono">
            ~{formatFishPerKg(product.rata_ikan_per_kg)} ekor/kg
          </Badge>
          <SyntheticDataBadge sumberData={product.sumber_data} />
        </div>
        <h1
          id="storefront-product-name"
          className="text-3xl leading-[1.15] font-semibold tracking-[-0.03em] sm:text-4xl"
        >
          {product.nama_produk}
        </h1>
        <p className="font-mono text-2xl font-semibold sm:text-[28px]">
          {formatRupiah(product.harga_per_kg_rp)}
          <span className="ml-1 text-base font-normal text-muted-foreground">
            / kg
          </span>
        </p>
        {product.deskripsi && (
          <p className="max-w-prose text-[15px] leading-[1.7] whitespace-pre-line text-muted-foreground">
            {product.deskripsi}
          </p>
        )}
      </div>

      <div className="grid gap-4 rounded-[var(--radius-card)] border border-border bg-card p-5 sm:p-6">
        <h2 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
          Cara pesan
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {ORDER_STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3 sm:flex-col">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-mono text-sm font-semibold text-accent-foreground"
              >
                {index + 1}
              </span>
              <div className="grid gap-1">
                <p className="text-sm font-semibold">{step.title}</p>
                <p className="text-[13px] leading-[1.6] text-muted-foreground">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function OrderCalculator({ product }: { product: PublicProduct }) {
  const idPrefix = useId();
  const weightId = `${idPrefix}-weight`;
  const weightHintId = `${idPrefix}-weight-hint`;
  const weightErrorId = `${idPrefix}-weight-error`;
  const nameId = `${idPrefix}-name`;
  const [weightInput, setWeightInput] = useState(() =>
    getDefaultOrderWeightInput(product.minimal_pemesanan_kg),
  );
  const [customerName, setCustomerName] = useState('');
  const [pickupMethod, setPickupMethod] =
    useState<StorefrontPickupMethod>('lokasi');

  const evaluation = evaluateOrderWeight(
    weightInput,
    product.minimal_pemesanan_kg,
  );
  const weightHundredths = evaluation.hundredths;
  const weightKg = weightHundredths !== null ? weightHundredths / 100 : null;
  const minOrderHundredths = Math.max(
    1,
    numberToHundredths(product.minimal_pemesanan_kg),
  );
  const availableHundredths = numberToHundredths(product.saldo_kg);
  const outOfStock = availableHundredths <= 0;
  const exceedsStock =
    !outOfStock &&
    weightHundredths !== null &&
    weightHundredths > availableHundredths;
  const canCapToStock =
    exceedsStock && availableHundredths >= minOrderHundredths;
  const estimatedTotalIdr =
    weightHundredths !== null
      ? calculateCashInflowIdr(weightHundredths, product.harga_per_kg_rp)
      : null;
  const fishRange =
    weightKg !== null
      ? formatFishRange(weightKg, product.rata_ikan_per_kg)
      : null;
  const pickup = getStorefrontPickupOption(pickupMethod);

  let whatsappMessage: string | null = null;
  if (outOfStock) {
    whatsappMessage = buildWhatsappStockInquiryMessage(
      weightKg !== null
        ? { productName: product.nama_produk, weightKg }
        : { productName: product.nama_produk },
    );
  } else if (weightKg !== null) {
    whatsappMessage = buildWhatsappOrderMessage({
      productName: product.nama_produk,
      weightKg,
      pricePerKgIdr: product.harga_per_kg_rp,
      avgFishPerKg: product.rata_ikan_per_kg,
      pickupLabel: pickup.messageLabel,
      customerName: customerName.trim(),
      availableWeightKg: product.saldo_kg,
    });
  }
  const isSyntheticProduct = product.sumber_data === 'sintetis';
  const whatsappUrl =
    !isSyntheticProduct && whatsappMessage
      ? buildWhatsappUrl(product.nomor_whatsapp, whatsappMessage)
      : null;
  const ctaLabel = outOfStock
    ? 'Tanya Ketersediaan Stok via WhatsApp'
    : 'Pesan Sekarang via WhatsApp';
  const describedBy = evaluation.error
    ? `${weightHintId} ${weightErrorId}`
    : weightHintId;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <Card className="gap-6 lg:sticky lg:top-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calculator className="size-5 text-primary" aria-hidden="true" />
          Hitung &amp; Pesan
        </CardTitle>
        <CardDescription>
          Estimasi harga dan jumlah ikan sebelum memesan lewat WhatsApp.
        </CardDescription>
      </CardHeader>

      {outOfStock && (
        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Stok siap jual sedang kosong. Tanyakan jadwal ketersediaan
            berikutnya ke admin lewat WhatsApp.
          </span>
        </Alert>
      )}

      <form className="grid gap-6" noValidate onSubmit={handleSubmit}>
        <div className="grid gap-3">
          <Label htmlFor={weightId}>Berat yang diinginkan</Label>
          <UnitInput
            id={weightId}
            unit="kg"
            inputMode="decimal"
            autoComplete="off"
            value={weightInput}
            aria-invalid={evaluation.error ? true : undefined}
            aria-describedby={describedBy}
            onChange={(event) => setWeightInput(event.target.value)}
          />
          <p
            id={weightHintId}
            className="text-[13px] leading-[1.6] text-muted-foreground"
          >
            Minimal {formatKg(product.minimal_pemesanan_kg)} kg. Gunakan koma
            untuk desimal, misalnya 2,5.
          </p>
          {evaluation.error && (
            <p id={weightErrorId} className="text-[13px] text-destructive">
              {evaluation.error}
            </p>
          )}
          <div
            role="group"
            aria-label="Pilih cepat berat pesanan"
            className="flex flex-wrap gap-2"
          >
            {QUICK_PICK_KG.map((kg) => {
              const chipHundredths = kg * 100;
              return (
                <Button
                  key={kg}
                  type="button"
                  variant="outline"
                  aria-pressed={weightHundredths === chipHundredths}
                  disabled={chipHundredths < minOrderHundredths}
                  onClick={() => setWeightInput(String(kg))}
                  className={cn(
                    'min-h-11 px-4 font-mono',
                    weightHundredths === chipHundredths &&
                      'border-primary bg-accent text-accent-foreground',
                  )}
                >
                  {kg} kg
                </Button>
              );
            })}
          </div>
        </div>

        <div
          aria-live="polite"
          className="grid gap-4 rounded-[var(--radius-control)] bg-accent p-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Estimasi Total Harga
              </span>
              <span className="font-mono text-2xl font-semibold text-foreground">
                {estimatedTotalIdr !== null
                  ? formatRupiah(estimatedTotalIdr)
                  : '—'}
              </span>
            </div>
            <div className="grid gap-1">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Estimasi Jumlah Ikan
              </span>
              <span className="font-mono text-2xl font-semibold text-foreground">
                {fishRange ?? '—'}
              </span>
            </div>
          </div>
          <p className="flex items-start gap-2 text-[13px] leading-[1.6] text-muted-foreground">
            <Scale className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Total akhir mengikuti berat aktual saat ikan ditimbang dan dikemas.
          </p>
        </div>

        {exceedsStock && (
          <Alert variant="warning">
            <CircleAlert
              className="mt-0.5 size-[18px] shrink-0"
              aria-hidden="true"
            />
            <div className="grid gap-3">
              <span>
                Stok siap jual saat ini {formatKg(product.saldo_kg)} kg.
                Sesuaikan pesanan Anda, atau tetap kirim pesan untuk menanyakan
                pesanan yang lebih besar ke admin.
              </span>
              {canCapToStock && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit"
                  onClick={() =>
                    setWeightInput(formatWeightInput(product.saldo_kg))
                  }
                >
                  Sesuaikan ke {formatKg(product.saldo_kg)} kg
                </Button>
              )}
            </div>
          </Alert>
        )}

        {!outOfStock && (
          <>
            <div className="grid gap-3">
              <Label htmlFor={nameId}>
                Nama Anda{' '}
                <span className="font-normal text-muted-foreground">
                  (opsional)
                </span>
              </Label>
              <Input
                id={nameId}
                autoComplete="name"
                maxLength={MAX_CUSTOMER_NAME_LENGTH}
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
              />
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium text-foreground">
                Metode Pengambilan
              </legend>
              <div className="grid gap-2">
                {STOREFRONT_PICKUP_OPTIONS.map((option) => {
                  const optionId = `${idPrefix}-pickup-${option.value}`;
                  const selected = pickupMethod === option.value;
                  return (
                    <label
                      key={option.value}
                      htmlFor={optionId}
                      className={cn(
                        'flex min-h-12 cursor-pointer flex-col gap-1 rounded-[var(--radius-control)] border px-4 py-3 text-left transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                        selected
                          ? 'border-primary bg-accent'
                          : 'border-input bg-card hover:bg-muted',
                      )}
                    >
                      <input
                        id={optionId}
                        type="radio"
                        name={`${idPrefix}-pickup`}
                        value={option.value}
                        checked={selected}
                        onChange={() => setPickupMethod(option.value)}
                        className="sr-only"
                      />
                      <span className="text-sm font-medium text-foreground">
                        {option.label}
                      </span>
                      <span className="text-[13px] leading-[1.5] text-muted-foreground">
                        {option.description}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </>
        )}

        <div className="grid gap-3">
          {whatsappUrl ? (
            <Button asChild className="w-full">
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                {ctaLabel}
                <span className="sr-only"> (membuka tab baru)</span>
              </a>
            </Button>
          ) : (
            <Button type="button" className="w-full" disabled>
              <MessageCircle aria-hidden="true" />
              {ctaLabel}
            </Button>
          )}
          <p className="text-center text-[13px] leading-[1.6] text-muted-foreground">
            {isSyntheticProduct
              ? 'Pemesanan WhatsApp dinonaktifkan sementara selama halaman menggunakan data contoh.'
              : 'Pesanan dikonfirmasi admin lewat WhatsApp. Tidak ada pembayaran di website ini.'}
          </p>
        </div>
      </form>
    </Card>
  );
}

function StorefrontLoading() {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 py-24 text-sm text-muted-foreground"
    >
      <LoaderCircle
        className="size-5 animate-spin text-primary"
        aria-hidden="true"
      />
      Memuat info produk…
    </div>
  );
}

function StorefrontError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4 py-16">
      <Alert variant="destructive">
        <CircleAlert
          className="mt-0.5 size-[18px] shrink-0"
          aria-hidden="true"
        />
        <div className="grid gap-1">
          <p className="font-medium">Info produk belum bisa dimuat.</p>
          <p>{message}</p>
        </div>
      </Alert>
      <Button type="button" variant="outline" onClick={onRetry}>
        Coba lagi
      </Button>
    </div>
  );
}

function StorefrontSeoSections({ product }: { product: PublicProduct }) {
  const faqs = buildStorefrontFaqs(product);
  const locationLabel =
    product.alamat.trim() || 'Kabupaten Jombang, Jawa Timur';

  return (
    <div className="mt-12 grid gap-10 border-t border-border pt-10">
      <section aria-labelledby="keunggulan-heading" className="grid gap-4">
        <div className="grid gap-1.5">
          <h2
            id="keunggulan-heading"
            className="text-xl leading-[1.3] font-semibold tracking-[-0.02em]"
          >
            Keunggulan Gurame Segar dari Kolam Sendiri
          </h2>
          <p className="max-w-prose text-sm leading-[1.6] text-muted-foreground">
            Informasi kualitas, ukuran konsumsi, dan cara penimbangan ikan
            gurame segar sebelum Anda memesan via WhatsApp.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {STOREFRONT_HIGHLIGHTS.map((item) => (
            <div
              key={item.title}
              className="grid gap-2 rounded-[var(--radius-card)] border border-border bg-card p-5"
            >
              <h3 className="text-base font-semibold tracking-[-0.01em]">
                {item.title}
              </h3>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="area-layanan-heading" className="grid gap-4">
        <div className="grid gap-1.5">
          <h2
            id="area-layanan-heading"
            className="flex items-center gap-2 text-xl leading-[1.3] font-semibold tracking-[-0.02em]"
          >
            <Truck className="size-5 text-primary" aria-hidden="true" />
            Area Pengambilan &amp; Pengiriman Lokal
          </h2>
          <p className="max-w-prose text-sm leading-[1.6] text-muted-foreground">
            Melayani pemesanan ikan gurame konsumsi di {locationLabel}
            {product.jam_operasional.trim()
              ? ` pada jam operasional ${product.jam_operasional.trim()}.`
              : '.'}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {STOREFRONT_SERVICE_AREAS.map((area) => (
            <div
              key={area.title}
              className="grid gap-2 rounded-[var(--radius-card)] border border-border bg-card p-5"
            >
              <h3 className="text-base font-semibold tracking-[-0.01em]">
                {area.title}
              </h3>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {area.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="grid gap-4">
        <div className="grid gap-1.5">
          <h2
            id="faq-heading"
            className="text-xl leading-[1.3] font-semibold tracking-[-0.02em]"
          >
            Pertanyaan yang Sering Diajukan (FAQ)
          </h2>
          <p className="max-w-prose text-sm leading-[1.6] text-muted-foreground">
            Jawaban ringkas seputar harga per kilogram, ukuran ikan, metode COD,
            dan konfirmasi pesanan WhatsApp.
          </p>
        </div>
        <div className="grid gap-3">
          {faqs.map((faq, index) => (
            <details
              key={faq.id}
              open={index === 0}
              className="seo-faq-details rounded-[var(--radius-card)] border border-border bg-card"
            >
              <summary className="seo-faq-summary flex min-h-12 cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-sm font-semibold text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span>{faq.question}</span>
                <ChevronDown
                  className="seo-faq-chevron size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border px-5 py-4 text-[13px] leading-[1.7] text-muted-foreground">
                <p>{faq.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

export function StorefrontPage() {
  const { state, retry } = usePublicProduct();

  useEffect(() => {
    setRobotsMeta('index, follow');
  }, []);

  useEffect(() => {
    if (state.status === 'ready') {
      syncStorefrontHead(state.product);
    }
  }, [state]);

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <StorefrontHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 lg:py-12">
        {state.status === 'loading' && <StorefrontLoading />}
        {state.status === 'error' && (
          <StorefrontError message={state.error} onRetry={retry} />
        )}
        {state.status === 'ready' && (
          <>
            {state.product.sumber_data === 'sintetis' && (
              <SyntheticDataNotice
                className="mb-6"
                description="Informasi harga, stok, dan kontak toko pada halaman ini masih berupa data contoh (sintetis), bukan data asli UMKM."
              />
            )}
            <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10">
              <ProductHero product={state.product} />
              <OrderCalculator
                key={state.product.minimal_pemesanan_kg}
                product={state.product}
              />
            </div>
            <StorefrontSeoSections product={state.product} />
          </>
        )}
      </main>
      <StorefrontFooter
        product={state.status === 'ready' ? state.product : null}
      />
      <CustomerChatWidget />
    </div>
  );
}
