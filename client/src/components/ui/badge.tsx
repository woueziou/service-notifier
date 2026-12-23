import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/** Pastille d'état : un point coloré et un mot. Pas d'icône. */
const badgeVariants = cva(
  "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm font-bold",
  {
    variants: {
      tone: {
        success: "bg-success-soft text-success [--dot:var(--success-fill)]",
        warning: "bg-warning-soft text-warning [--dot:var(--warning-fill)]",
        danger: "bg-danger-soft text-danger [--dot:var(--danger-fill)]",
        neutral: "bg-muted text-muted-foreground [--dot:var(--neutral-fill)]",
        outline: "border border-border-strong text-muted-foreground [--dot:var(--neutral-fill)]",
        brand: "border border-brand/30 text-brand [--dot:var(--brand)]",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
)

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  dot?: boolean
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, tone, dot = true, children, ...props }, ref) => (
    <span ref={ref} className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-[rgb(var(--dot))]" />}
      {children}
    </span>
  ),
)
Badge.displayName = "Badge"
