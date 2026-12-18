import { Info } from 'lucide-react';
import type { SumberData } from '@/api/product';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export function SyntheticDataBadge({
  sumberData,
  className,
}: {
  sumberData: SumberData | null | undefined;
  className?: string;
}) {
  if (sumberData !== 'sintetis') return null;

  return (
    <Badge
      variant="koreksi"
      className={cn('px-2 py-0.5 text-[11px] font-medium', className)}
    >
      Data contoh
    </Badge>
  );
}

export function SyntheticDataNotice({
  title = 'Data contoh.',
  description,
  className,
}: {
  title?: string;
  description: string;
  className?: string;
}) {
  return (
    <Alert variant="info" role="note" className={className}>
      <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
      <p className="m-0">
        <strong className="font-semibold">{title}</strong> {description}
      </p>
    </Alert>
  );
}
