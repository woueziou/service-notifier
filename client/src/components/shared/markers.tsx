import * as React from "react"
import { TooltipContent, TooltipRoot, TooltipTrigger } from "@/components/ui/tooltip"

/** Définition d'une mesure : libellé souligné en pointillé, explication au survol ou au focus. */
export function Term({ children, definition }: { children: React.ReactNode; definition: React.ReactNode }) {
  return (
    <TooltipRoot>
      <TooltipTrigger asChild>
        <button type="button" className="cursor-help rounded-sm underline decoration-border-strong decoration-dotted underline-offset-4">
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{definition}</TooltipContent>
    </TooltipRoot>
  )
}
