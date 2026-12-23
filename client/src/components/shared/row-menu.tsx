import * as React from "react"
import { MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tooltip } from "@/components/ui/tooltip"

/** Menu d'actions d'une ligne : toujours le même bouton « … » en fin de ligne. */
export function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <Tooltip label="Actions">
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="text-subtle hover:text-foreground data-[state=open]:bg-muted">
            <MoreHorizontal aria-hidden />
            <span className="sr-only">Actions pour {label}</span>
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent>{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
