import * as React from 'react'
import { cn } from '@/lib/utils'

export const Input = React.forwardRef<HTMLInputElement, React.ComponentPropsWithoutRef<'input'>>(
  ({ className, ...props }, ref) => (
    <input {...props} ref={ref} className={cn('min-h-12 w-full rounded-xl border px-3 text-base', className)} />
  ),
)
Input.displayName = 'Input'
