export interface SeoPublicProduct {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: number;
  minimal_pemesanan_kg: number;
  saldo_kg: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
  tanggal_update: string;
}

export interface StorefrontHighlight {
  title: string;
  description: string;
}

export interface StorefrontServiceArea {
  title: string;
  description: string;
}

export interface StorefrontFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface StorefrontSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
}

export const DEFAULT_STOREFRONT_TITLE =
  'Ikan Gurame Segar Jombang — Harga per Kg & Stok Live | Usaha Gurame';

export const DEFAULT_STOREFRONT_DESCRIPTION =
  'Jual ikan gurame segar dari kolam di Jombang. Cek stok live, hitung estimasi harga per kg, dan pesan via WhatsApp (COD, ambil di lokasi, atau kurir).';

export const STOREFRONT_HIGHLIGHTS: StorefrontHighlight[] = [
  {
    title: 'Langsung dari Kolam Jombang',
    description:
      'Ikan gurame konsumsi dirawat dan disortir langsung dari kolam budidaya sendiri di Kabupaten Jombang agar tetap segar hingga ke tangan pembeli.',
  },
  {
    title: 'Ukuran & Estimasi Transparan',
    description:
      'Kalkulator menampilkan estimasi jumlah ekor dan total harga secara langsung berdasarkan rata-rata ukuran ikan per kilogram yang sedang tersedia.',
  },
  {
    title: 'Timbang Aktual Sebelum Bayar',
    description:
      'Harga akhir mengikuti berat bersih aktual saat ikan ditimbang bersama admin, sehingga cocok untuk kebutuhan rumah tangga, warung makan, maupun acara.',
  },
];

export const STOREFRONT_SERVICE_AREAS: StorefrontServiceArea[] = [
  {
    title: 'Ambil di Lokasi (Jombang)',
    description:
      'Datang langsung ke titik penjualan kami di Kabupaten Jombang sesuai jam operasional untuk memilih dan melihat proses timbang secara langsung.',
  },
  {
    title: 'COD (Bayar di Tempat)',
    description:
      'Pesanan diantar ke alamat area Jombang dan sekitarnya, lalu dibayar tunai saat ikan Anda terima dalam kondisi segar.',
  },
  {
    title: 'Diantar / Kurir Lokal',
    description:
      'Pengiriman terjadwal untuk pesanan rumah tangga, usaha kuliner, atau katering di wilayah Jombang dengan koordinasi ongkos dan waktu via WhatsApp.',
  },
];

export const STOREFRONT_SERVICE_AREA_NOTE =
  'Layanan COD dan Diantar / Kurir hanya untuk wilayah Kabupaten Jombang dan sekitarnya. Pembeli dari luar area tersebut tetap dapat memilih Ambil di Lokasi.';

export function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

export function formatSeoRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function formatSeoKg(weightKg: number): string {
  const safe = Number.isFinite(weightKg) ? weightKg : 0;
  return safe.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatAvgFishPerKg(avgFishPerKg: number): string {
  const safe = Number.isFinite(avgFishPerKg) ? avgFishPerKg : 0;
  return safe.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function normalizeWhatsappNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  const withoutPlus = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  const normalized = withoutPlus.startsWith('0')
    ? `62${withoutPlus.slice(1)}`
    : withoutPlus;
  return /^62[0-9]{7,13}$/.test(normalized) ? normalized : null;
}

export function isSafeHttpImageUrl(
  value: string,
  requireHttps: boolean,
): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) {
      return false;
    }
    if (requireHttps) {
      return parsed.protocol === 'https:';
    }
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveProductImageUrl(
  product: SeoPublicProduct | null,
  origin: string,
  requireHttps: boolean,
): string {
  const base = normalizeOrigin(origin);
  if (product?.url_foto && isSafeHttpImageUrl(product.url_foto, requireHttps)) {
    return product.url_foto;
  }
  return `${base}/og-gurame.jpg`;
}

export function serializeJsonSafe(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function truncateSeoText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut =
    lastSpace >= Math.floor(maxLength * 0.6)
      ? sliced.slice(0, lastSpace)
      : sliced;
  return `${cut.replace(/[.,;:!?—-]+$/, '')}…`;
}

const INDONESIAN_DAY_MAP: Record<string, string> = {
  senin: 'Mo',
  selasa: 'Tu',
  rabu: 'We',
  kamis: 'Th',
  jumat: 'Fr',
  "jum'at": 'Fr',
  sabtu: 'Sa',
  minggu: 'Su',
  ahad: 'Su',
};

export function parseOpeningHoursToSchema(raw: string): string | undefined {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return undefined;

  const timeMatch = normalized.match(
    /(\d{1,2})[:.](\d{2})\s*[–—-]\s*(\d{1,2})[:.](\d{2})/,
  );
  if (!timeMatch) return undefined;

  const openHour = timeMatch[1]!.padStart(2, '0');
  const openMin = timeMatch[2]!;
  const closeHour = timeMatch[3]!.padStart(2, '0');
  const closeMin = timeMatch[4]!;
  if (
    Number(openHour) > 23 ||
    Number(closeHour) > 23 ||
    Number(openMin) > 59 ||
    Number(closeMin) > 59
  ) {
    return undefined;
  }

  let dayCode = 'Mo-Su';
  const dayRangeMatch = normalized.match(
    /\b(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad)\s*(?:[–—-]|s\.?d\.?|sampai)\s*(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad)\b/,
  );
  if (dayRangeMatch) {
    const startDay = INDONESIAN_DAY_MAP[dayRangeMatch[1]!];
    const endDay = INDONESIAN_DAY_MAP[dayRangeMatch[2]!];
    if (startDay && endDay) {
      dayCode = startDay === endDay ? startDay : `${startDay}-${endDay}`;
    }
  } else if (normalized.includes('setiap hari')) {
    dayCode = 'Mo-Su';
  }

  return `${dayCode} ${openHour}:${openMin}-${closeHour}:${closeMin}`;
}

export function buildStorefrontFaqs(
  product: SeoPublicProduct,
): StorefrontFaqItem[] {
  const minKg = formatSeoKg(product.minimal_pemesanan_kg);
  const pricePerKg = formatSeoRupiah(product.harga_per_kg_rp);
  const avgFish = formatAvgFishPerKg(product.rata_ikan_per_kg);
  const locationText = product.alamat.trim() || 'Kabupaten Jombang, Jawa Timur';
  const hoursText =
    product.jam_operasional.trim() || 'setiap hari sesuai jam operasional';
  const stockSummary =
    product.saldo_kg > 0
      ? `Saat ini tersedia stok siap jual sekitar ${formatSeoKg(product.saldo_kg)} kg yang diperbarui berkala.`
      : 'Saat ini stok siap jual sedang kosong, namun Anda tetap bisa menanyakan jadwal panen berikutnya lewat tombol WhatsApp.';

  return [
    {
      id: 'harga-dan-minimal-order',
      question: `Berapa harga ${product.nama_produk} per kg dan minimal pemesanannya?`,
      answer: `Harga acuan saat ini adalah ${pricePerKg} per kg dengan minimal pemesanan ${minKg} kg. ${stockSummary}`,
    },
    {
      id: 'jumlah-ekor-per-kg',
      question: '1 kg ikan gurame segar berisi berapa ekor?',
      answer: `Ukuran rata-rata ikan saat ini sekitar ${avgFish} ekor per kg. Anda dapat memasukkan berat pesanan di kalkulator untuk melihat perkiraan rentang jumlah ekor sebelum memesan.`,
    },
    {
      id: 'cara-pesan-whatsapp',
      question: 'Bagaimana cara memesan ikan gurame lewat website ini?',
      answer:
        'Masukkan berat pesanan (kg), pilih metode pengambilan, lalu klik tombol Pesan Sekarang via WhatsApp. Pesan pesanan akan terisi otomatis agar admin dapat langsung mengonfirmasi ketersediaan dan jadwal pengambilan.',
    },
    {
      id: 'berat-aktual-penimbangan',
      question: 'Apakah total harga di kalkulator sudah final?',
      answer:
        'Angka di website merupakan estimasi awal. Karena ikan hidup atau segar memiliki bobot alami per ekor, total pembayaran akhir dihitung dari hasil timbangan aktual saat dikemas.',
    },
    {
      id: 'metode-pengambilan-cod',
      question: 'Apakah tersedia layanan COD atau ambil langsung di lokasi?',
      answer: `Ya. Tersedia pilihan Ambil di Lokasi (${locationText}), COD (bayar tunai saat terima), dan Diantar / Kurir untuk area Jombang dan sekitarnya pada jam operasional ${hoursText}.`,
    },
    {
      id: 'area-layanan',
      question:
        'Daerah mana saja yang dilayani untuk COD dan pengantaran gurame?',
      answer: `Layanan COD dan Diantar / Kurir hanya untuk wilayah Kabupaten Jombang dan sekitarnya. Pembeli dari luar area tersebut tetap dapat datang Ambil di Lokasi (${locationText}) pada jam operasional ${hoursText}, atau menanyakan kemungkinan pengiriman lewat WhatsApp terlebih dahulu.`,
    },
    {
      id: 'pesanan-jumlah-besar',
      question:
        'Bagaimana jika kebutuhan saya melebihi stok siap jual di website?',
      answer:
        'Anda tetap dapat mengirim pesan WhatsApp dengan berat yang diinginkan. Admin akan membantu mengecek jadwal sortir atau panen kolam berikutnya untuk pesanan partai besar atau acara.',
    },
  ];
}

export function buildStorefrontSeoMetadata(
  product: SeoPublicProduct | null,
  origin: string,
  requireHttps = false,
): StorefrontSeoMetadata {
  const base = normalizeOrigin(origin);
  const canonicalUrl = `${base}/`;
  const imageUrl = resolveProductImageUrl(product, base, requireHttps);

  if (!product) {
    return {
      title: DEFAULT_STOREFRONT_TITLE,
      description: truncateSeoText(DEFAULT_STOREFRONT_DESCRIPTION, 160),
      canonicalUrl,
      imageUrl,
    };
  }

  const priceText = formatSeoRupiah(product.harga_per_kg_rp);
  const stockPhrase =
    product.saldo_kg > 0
      ? `Stok ${formatSeoKg(product.saldo_kg)} kg.`
      : 'Cek jadwal panen via WhatsApp.';
  const cityLabel = product.alamat.trim() || 'Jombang, Jawa Timur';
  const rawTitle = `${product.nama_produk} Jombang — ${priceText}/kg | Usaha Gurame`;
  const title = truncateSeoText(rawTitle, 65);
  const rawDescription = `Jual ${product.nama_produk.toLowerCase()} ${priceText}/kg di ${cityLabel}. ${stockPhrase} Hitung estimasi & pesan COD atau ambil di lokasi via WhatsApp.`;

  return {
    title,
    description: truncateSeoText(rawDescription, 160),
    canonicalUrl,
    imageUrl,
  };
}

export function buildStorefrontJsonLd(
  product: SeoPublicProduct,
  origin: string,
  options: {
    faqs?: StorefrontFaqItem[];
    requireHttps?: boolean;
  } = {},
): Record<string, unknown> {
  const base = normalizeOrigin(origin);
  const canonicalUrl = `${base}/`;
  const requireHttps = options.requireHttps ?? false;
  const imageUrl = resolveProductImageUrl(product, base, requireHttps);
  const businessId = `${canonicalUrl}#business`;
  const websiteId = `${canonicalUrl}#website`;
  const productId = `${canonicalUrl}#product`;
  const addressText = product.alamat.trim() || 'Kabupaten Jombang, Jawa Timur';
  const normalizedPhone = normalizeWhatsappNumber(product.nomor_whatsapp);
  const telephone = normalizedPhone ? `+${normalizedPhone}` : undefined;
  const faqs = options.faqs ?? buildStorefrontFaqs(product);
  const avgFish = formatAvgFishPerKg(product.rata_ikan_per_kg);
  const openingHours = parseOpeningHoursToSchema(product.jam_operasional);
  const description = [
    product.deskripsi.trim(),
    `Harga ${formatSeoRupiah(product.harga_per_kg_rp)}/kg, estimasi ~${avgFish} ekor/kg, minimal order ${formatSeoKg(product.minimal_pemesanan_kg)} kg.`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: 'Usaha Gurame',
        url: canonicalUrl,
        inLanguage: 'id-ID',
      },
      {
        '@type': ['LocalBusiness', 'Store'],
        '@id': businessId,
        name: 'Usaha Gurame',
        url: canonicalUrl,
        image: imageUrl,
        ...(telephone ? { telephone } : {}),
        priceRange: 'Rp',
        address: {
          '@type': 'PostalAddress',
          streetAddress: addressText,
          addressLocality: 'Kabupaten Jombang',
          addressRegion: 'Jawa Timur',
          addressCountry: 'ID',
        },
        areaServed: {
          '@type': 'AdministrativeArea',
          name: 'Kabupaten Jombang, Jawa Timur',
          sameAs: 'https://id.wikipedia.org/wiki/Kabupaten_Jombang',
        },
        ...(openingHours ? { openingHours } : {}),
        ...(telephone
          ? {
              contactPoint: {
                '@type': 'ContactPoint',
                telephone,
                contactType: 'sales',
                availableLanguage: ['id'],
              },
            }
          : {}),
      },
      {
        '@type': 'Product',
        '@id': productId,
        name: product.nama_produk,
        description,
        image: [imageUrl],
        sku: 'gurame-segar',
        category: 'Ikan Segar / Ikan Gurame Konsumsi',
        brand: {
          '@type': 'Brand',
          name: 'Usaha Gurame',
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'IDR',
          price: product.harga_per_kg_rp,
          availability:
            product.saldo_kg > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: product.harga_per_kg_rp,
            priceCurrency: 'IDR',
            unitCode: 'KGM',
            unitText: 'kg',
          },
          eligibleQuantity: {
            '@type': 'QuantitativeValue',
            minValue: product.minimal_pemesanan_kg,
            unitCode: 'KGM',
          },
          seller: {
            '@id': businessId,
          },
          areaServed: {
            '@type': 'AdministrativeArea',
            name: 'Kabupaten Jombang, Jawa Timur',
          },
          availableDeliveryMethod: 'https://schema.org/OnSitePickup',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };
}
