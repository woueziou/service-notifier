import * as React from "react"
import { TooltipContent, TooltipRoot, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/** Texte tronqué sur une ligne ; l'infobulle n'apparaît que si le texte est réellement coupé. */
export function Truncate({ children, className, mono }: { children: string; className?: string; mono?: boolean }) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const [open, setOpen] = React.useState(false)
  return (
    <TooltipRoot
      open={open}
      onOpenChange={(next) => {
        const el = ref.current
        setOpen(next && !!el && el.scrollWidth > el.clientWidth)
      }}
    >
      <TooltipTrigger asChild>
        <span ref={ref} className={cn("block truncate", mono && "font-mono text-sm", className)}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent className={cn("max-w-sm break-words", mono && "font-mono")}>{children}</TooltipContent>
    </TooltipRoot>
  )
}
