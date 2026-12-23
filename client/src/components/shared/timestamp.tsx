import { formatDateTime, formatFullDateTime } from "@/lib/format"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/** Date courte en chasse fixe ; la date complète est dans l'infobulle. */
export function Timestamp({ value, className }: { value: string; className?: string }) {
  return (
    <Tooltip label={formatFullDateTime(value)}>
      <time dateTime={value} className={cn("whitespace-nowrap font-mono text-sm text-muted-foreground", className)}>
        {formatDateTime(value)}
      </time>
    </Tooltip>
  )
}
