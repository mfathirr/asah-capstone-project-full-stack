import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'relative flex w-full items-start gap-3 rounded-[var(--radius-control)] border p-4 text-[13px] leading-[1.6]',
  {
    variants: {
      variant: {
        default: 'border-border bg-muted text-foreground',
        info: 'border-border bg-accent text-accent-foreground',
        destructive: 'border-destructive bg-kematian-bg text-kematian-text',
        warning: 'border-koreksi-border bg-koreksi-bg text-koreksi-text',
        success: 'border-masuk-border bg-masuk-bg text-masuk-text',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof variants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      {...props}
      className={cn(variants({ variant }), className)}
    />
  );
}
