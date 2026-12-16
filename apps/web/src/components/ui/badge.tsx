import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium leading-none',
  {
    variants: {
      variant: {
        masuk: 'border-masuk-border bg-masuk-bg text-masuk-text',
        terjual: 'border-terjual-border bg-terjual-bg text-terjual-text',
        kematian: 'border-kematian-border bg-kematian-bg text-kematian-text',
        koreksi: 'border-koreksi-border bg-koreksi-bg text-koreksi-text',
        model: 'border-model-border bg-model-bg text-model-text',
        neutral: 'border-border bg-muted text-muted-foreground',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
