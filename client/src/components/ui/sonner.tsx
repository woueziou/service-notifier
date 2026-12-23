import { Toaster as Sonner } from "sonner"
import { useTheme } from "@/components/app/theme"

/** Notifications : une seule instance, montée à la racine. */
export function Toaster() {
  const { resolved } = useTheme()
  return (
    <Sonner
      theme={resolved}
      position="bottom-right"
      gap={8}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-start gap-3 rounded-lg border border-border bg-popover p-4 text-base text-foreground shadow-overlay sm:w-[22rem]",
          title: "font-bold",
          description: "text-muted-foreground",
          icon: "mt-0.5",
          success: "[&_[data-icon]]:text-success",
          error: "[&_[data-icon]]:text-danger",
          actionButton: "ml-auto shrink-0 rounded px-2 py-1 font-bold text-brand hover:bg-muted",
        },
      }}
    />
  )
}
