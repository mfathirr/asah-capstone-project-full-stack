import { memo } from 'react';
import { AlertTriangle, ArrowUpRight, Info } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DS_DASHBOARD_BASE_URL,
  DS_DASHBOARD_PANTAU_URL,
  formatForecastFishCount,
  formatForecastKgOneDecimal,
  type StockForecastData,
  type StockForecastWeek,
  type StockForecastWeekStatus,
} from '@/lib/ds-forecast';
import {
  formatCalendarDate,
  formatShortCalendarDate,
  formatShortDateRange,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const WEEK_STATUS_STYLES: Record<
  StockForecastWeekStatus,
  { container: string; text: string; label: string }
> = {
  aman: {
    container: 'border-masuk-border bg-masuk-bg',
    text: 'text-masuk-text',
    label: 'Aman',
  },
  menipis: {
    container: 'border-koreksi-border bg-koreksi-bg',
    text: 'text-koreksi-text',
    label: 'Menipis',
  },
  kurang: {
    container: 'border-kematian-border bg-kematian-bg',
    text: 'text-kematian-text',
    label: 'Kurang',
  },
};

function formatWeekStatusLine(week: StockForecastWeek): string {
  const statusMeta = WEEK_STATUS_STYLES[week.status];
  if (week.sisa_ekor < 0 || week.status === 'kurang') {
    return `Kurang ${formatForecastFishCount(Math.abs(week.sisa_ekor))} ekor`;
  }
  return `Sisa ${formatForecastFishCount(week.sisa_ekor)} ekor · ${statusMeta.label}`;
}

export const StockForecastCard = memo(function StockForecastCard({
  forecast,
}: {
  forecast: StockForecastData;
}) {
  const refDateLabel = formatCalendarDate(forecast.tanggal_acuan);
  const refShortDate = formatShortCalendarDate(forecast.tanggal_acuan);
  const lastWeek = forecast.per_minggu[forecast.per_minggu.length - 1];
  const horizonShortDate = lastWeek
    ? formatShortCalendarDate(lastWeek.selesai)
    : refShortDate;
  const depletionInfo = forecast.perkiraan_habis;
  const depletionShortDate = depletionInfo
    ? formatShortCalendarDate(depletionInfo.tanggal)
    : null;
  const hasShortage =
    forecast.kekurangan_28_hari.ekor > 0 || forecast.kekurangan_28_hari.kg > 0;

  const dashboardLinks = [
    {
      label: 'Buku penjualan 2026',
      href: DS_DASHBOARD_BASE_URL,
      variant: 'outline' as const,
    },
    {
      label: 'Pantau stok',
      href: DS_DASHBOARD_PANTAU_URL,
      variant: 'outline' as const,
    },
    {
      label: 'Rincian perkiraan',
      href: forecast.tautan_rincian,
      variant: 'default' as const,
    },
  ];

  return (
    <Card aria-labelledby="stock-forecast-heading" className="gap-5 p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="stock-forecast-heading"
          className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]"
        >
          Analisis &amp; perkiraan stok
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="model">{forecast.label.hasil}</Badge>
          <Badge variant="koreksi">{forecast.label.data}</Badge>
        </div>
      </div>

      {depletionInfo && depletionShortDate ? (
        <Alert variant="warning" role="status">
          <AlertTriangle
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <p className="m-0">
            <strong className="font-semibold">
              Stok diperkirakan habis sekitar{' '}
              {formatCalendarDate(depletionInfo.tanggal)}
            </strong>{' '}
            ({depletionInfo.hari_setelah_acuan} hari setelah {refShortDate}).
            {hasShortage ? (
              <>
                {' '}
                Sampai {horizonShortDate} masih kurang sekitar{' '}
                <strong className="font-semibold">
                  {formatForecastFishCount(forecast.kekurangan_28_hari.ekor)}{' '}
                  ekor (
                  {formatForecastKgOneDecimal(forecast.kekurangan_28_hari.kg)}{' '}
                  kg)
                </strong>
                : siapkan panen sebelum {depletionShortDate}.
              </>
            ) : (
              <> Siapkan panen sebelum {depletionShortDate}.</>
            )}
          </p>
        </Alert>
      ) : hasShortage ? (
        <Alert variant="warning" role="status">
          <AlertTriangle
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <p className="m-0">
            Sampai {horizonShortDate} stok diperkirakan masih kurang sekitar{' '}
            <strong className="font-semibold">
              {formatForecastFishCount(forecast.kekurangan_28_hari.ekor)} ekor (
              {formatForecastKgOneDecimal(forecast.kekurangan_28_hari.kg)} kg)
            </strong>
            .
          </p>
        </Alert>
      ) : (
        <Alert variant="success" role="status">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <p className="m-0">
            Stok acuan diperkirakan mencukupi kebutuhan penjualan sampai{' '}
            <strong className="font-semibold">{horizonShortDate}</strong>.
          </p>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="grid gap-1 rounded-[var(--radius-control)] border border-border bg-card p-4">
          <span className="text-[13px] leading-[1.5] text-muted-foreground">
            Stok per {refDateLabel}
          </span>
          <span className="font-mono text-[22px] leading-[1.3] font-semibold tracking-[-0.03em] text-foreground">
            {formatForecastFishCount(forecast.stok_acuan.ekor)} ekor
          </span>
          <span className="font-mono text-[13px] leading-[1.5] text-muted-foreground">
            setara {formatForecastKgOneDecimal(forecast.stok_acuan.kg)} kg
          </span>
        </div>

        <div className="grid gap-1 rounded-[var(--radius-control)] border border-border bg-card p-4">
          <span className="text-[13px] leading-[1.5] text-muted-foreground">
            Perkiraan terjual 4 minggu
          </span>
          <span className="font-mono text-[22px] leading-[1.3] font-semibold tracking-[-0.03em] text-foreground">
            {formatForecastFishCount(forecast.terjual_28_hari.ekor)} ekor
          </span>
          <span
            title={forecast.rata_meleset_28_hari.keterangan}
            className="font-mono text-[13px] leading-[1.5] text-muted-foreground"
          >
            ±{formatForecastFishCount(forecast.rata_meleset_28_hari.ekor)} ekor
            · setara {formatForecastKgOneDecimal(forecast.terjual_28_hari.kg)}{' '}
            kg
            {forecast.rata_meleset_28_hari.keterangan && (
              <span className="sr-only">
                {' '}
                ({forecast.rata_meleset_28_hari.keterangan})
              </span>
            )}
          </span>
        </div>

        <div className="grid gap-1 rounded-[var(--radius-control)] border border-border bg-card p-4">
          <span className="text-[13px] leading-[1.5] text-muted-foreground">
            Stok habis sekitar
          </span>
          <span className="font-mono text-[22px] leading-[1.3] font-semibold tracking-[-0.03em] text-foreground">
            {depletionInfo
              ? formatCalendarDate(depletionInfo.tanggal)
              : 'Mencukupi'}
          </span>
          <span className="font-mono text-[13px] leading-[1.5] text-muted-foreground">
            {depletionInfo
              ? `${depletionInfo.hari_setelah_acuan} hari setelah ${refShortDate}`
              : `Hingga ${horizonShortDate}`}
          </span>
        </div>
      </div>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {forecast.per_minggu.map((week) => {
          const style = WEEK_STATUS_STYLES[week.status];
          return (
            <li
              key={week.minggu}
              className={cn(
                'grid gap-1 rounded-[var(--radius-control)] border px-4 py-3',
                style.container,
              )}
            >
              <span className="text-xs leading-[1.5] text-muted-foreground">
                Minggu {week.minggu} ·{' '}
                {formatShortDateRange(week.mulai, week.selesai)}
              </span>
              <span
                className={cn(
                  'font-mono text-sm leading-[1.4] font-semibold',
                  style.text,
                )}
              >
                {formatWeekStatusLine(week)}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <span className="text-sm text-muted-foreground">Buka dasbor:</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {dashboardLinks.map((item) => (
            <Button
              key={item.label}
              variant={item.variant}
              asChild
              className="min-h-11 px-4 py-2.5"
            >
              <a href={item.href} target="_blank" rel="noopener noreferrer">
                <span>{item.label}</span>
                <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only"> (buka di tab baru)</span>
              </a>
            </Button>
          ))}
        </div>
      </div>

      {forecast.keterangan && (
        <p className="m-0 text-xs leading-[1.6] text-muted-foreground">
          {forecast.keterangan}
        </p>
      )}
    </Card>
  );
});
