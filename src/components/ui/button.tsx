import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-r from-[var(--brand-action)] to-[var(--brand-action-strong)] text-[var(--brand-action-foreground)] shadow-[0_12px_26px_var(--brand-shadow)] hover:from-[var(--brand-action-hover)] hover:to-[var(--brand-action-strong)] hover:shadow-[0_16px_32px_var(--brand-shadow)] active:shadow-[0_8px_18px_var(--brand-shadow)]",
        destructive:
          "bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "border border-[var(--brand-border)] bg-transparent text-[var(--brand-ink)] shadow-[0_6px_16px_rgba(7,33,20,0.12)] hover:bg-[var(--brand-surface-soft)] hover:text-[var(--brand-ink)] dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-[var(--brand-action-soft)] text-[var(--brand-ink)] shadow-[0_10px_18px_rgba(7,33,20,0.12)] hover:bg-[var(--brand-surface-soft)]",
        ghost:
          "text-[var(--brand-ink)] hover:bg-[var(--brand-surface-soft)] hover:text-[var(--brand-ink)] dark:hover:bg-[var(--brand-action-soft)]/40",
        link: "text-[var(--brand-action)] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
