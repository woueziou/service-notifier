import { ChevronsUpDown } from "lucide-react"
import { useLogout } from "@/components/app/use-logout"
import { roleLabel, roleSummary } from "@/lib/permissions"
import { useSession } from "@/components/app/session"
import { useTheme, type Theme } from "@/components/app/theme"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function UserMenu({ compact }: { compact?: boolean }) {
  const { me } = useSession()
  const { theme, setTheme } = useTheme()
  const onLogout = useLogout()
  if (!me) return null

  const initials = me.email.slice(0, 2).toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <button
            type="button"
            className="flex size-9 items-center justify-center rounded-full border border-border-strong bg-background font-mono text-xs font-bold"
            aria-label={`Compte : ${me.email}`}
          >
            {initials}
          </button>
        ) : (
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-muted data-[state=open]:bg-muted"
          >
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border-strong bg-background font-mono text-xs font-bold">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-bold">{me.email}</span>
              <span className="block text-sm text-muted-foreground">{roleLabel[me.role]}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-subtle" aria-hidden />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} side={compact ? "bottom" : "top"} className="w-72">
        <div className="px-2.5 py-2">
          <p className="truncate font-bold">{me.email}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {roleLabel[me.role]}. {roleSummary[me.role]}
          </p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Thème</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          <DropdownMenuRadioItem value="light">Clair</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Sombre</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">Selon le système</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout}>Se déconnecter</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
