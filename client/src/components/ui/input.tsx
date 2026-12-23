import * as React from "react"
import { cn } from "@/lib/utils"

export const inputClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 text-base text-foreground transition-colors placeholder:text-subtle hover:border-foreground/40 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger"

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(inputClass, className)} {...props} />,
)
Input.displayName = "Input"
