import { DayPicker, type DayPickerProps } from "react-day-picker"
import { fr } from "react-day-picker/locale"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

/** Calendrier unique de l'application (jamais de <input type="date">). */
export function Calendar({ className, classNames, ...props }: DayPickerProps) {
  return (
    <DayPicker
      locale={fr}
      weekStartsOn={1}
      showOutsideDays
      className={cn("select-none", className)}
      classNames={{
        months: "relative flex flex-col gap-6 sm:flex-row",
        month: "flex flex-col gap-3",
        month_caption: "flex h-8 items-center justify-center",
        caption_label: "text-base font-bold capitalize",
        nav: "absolute inset-x-0 top-0 z-10 flex items-center justify-between",
        button_previous:
          "flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30",
        button_next:
          "flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30",
        month_grid: "border-collapse",
        weekdays: "flex",
        weekday: "flex size-9 items-center justify-center text-sm font-normal text-subtle",
        week: "mt-0.5 flex",
        day: "size-9 p-0 text-center font-mono text-sm [&.rdp-range_middle]:bg-muted [&.rdp-range_start]:rounded-l-md [&.rdp-range_end]:rounded-r-md [&.rdp-range_start]:bg-muted [&.rdp-range_end]:bg-muted",
        day_button:
          "flex size-9 items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        selected: "rdp-selected",
        range_start: "rdp-range_start [&>button]:bg-primary [&>button]:text-primary-foreground [&>button:hover]:bg-primary-hover",
        range_end: "rdp-range_end [&>button]:bg-primary [&>button]:text-primary-foreground [&>button:hover]:bg-primary-hover",
        range_middle: "rdp-range_middle",
        today: "[&>button]:font-bold [&>button]:underline [&>button]:decoration-brand-gold [&>button]:decoration-2 [&>button]:underline-offset-4",
        outside: "text-subtle/60",
        disabled: "text-subtle/40 [&>button]:pointer-events-none",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? <ChevronLeft className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />,
      }}
      {...props}
    />
  )
}
