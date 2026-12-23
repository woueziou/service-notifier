import * as React from "react"
import { OTPInput, OTPInputContext } from "input-otp"
import { cn } from "@/lib/utils"

export const InputOTP = React.forwardRef<
  React.ElementRef<typeof OTPInput>,
  React.ComponentPropsWithoutRef<typeof OTPInput>
>(({ className, containerClassName, ...props }, ref) => (
  <OTPInput
    ref={ref}
    containerClassName={cn("flex w-full items-center gap-1 has-[:disabled]:opacity-50 sm:gap-2", containerClassName)}
    className={cn("disabled:cursor-not-allowed", className)}
    {...props}
  />
))
InputOTP.displayName = "InputOTP"

export const InputOTPGroup = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5", className)} {...props} />
)

export function InputOTPSlot({ index, invalid, className }: { index: number; invalid?: boolean; className?: string }) {
  const ctx = React.useContext(OTPInputContext)
  const { char, hasFakeCaret, isActive } = ctx.slots[index]
  return (
    <div
      className={cn(
        "relative flex h-12 min-w-0 flex-1 items-center justify-center rounded-md border border-input bg-background font-mono text-lg transition-colors sm:h-14 sm:text-xl",
        isActive && "border-ring outline outline-2 outline-ring/25",
        invalid && "border-danger",
        className,
      )}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-6 w-px animate-caret-blink bg-brand" />
        </div>
      )}
    </div>
  )
}
