import * as React from 'react'
import { cn } from '@/lib/utils'

export interface ButtonProps extends React.ComponentPropsWithoutRef<'button'> {
  variant?: 'default' | 'outline' | 'ghost'
  size?: 'default' | 'sm'
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', type = 'button', ...props }, ref) => (
    <button {...props} type={type} ref={ref} className={cn(
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl disabled:opacity-60',
      size === 'sm' ? 'px-3 text-sm' : 'px-4 py-3',
      variant === 'default' && 'bg-[var(--ob-action,#050f2a)] text-white hover:brightness-125',
      variant === 'outline' && 'border border-current hover:bg-current/5',
      variant === 'ghost' && 'hover:underline',
      className,
    )} />
  ),
)
Button.displayName = 'Button'
