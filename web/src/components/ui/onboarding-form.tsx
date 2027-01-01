// Adapted from the Onboarding Form by @ravikatiyar162 on 21st.dev.
import * as React from 'react'
import { motion, useReducedMotion, type HTMLMotionProps, type Variants } from 'framer-motion'
import { AtSign, Loader2, Upload } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import './onboarding-form.css'

export interface OnboardingFormProps extends Omit<HTMLMotionProps<'div'>, 'onSubmit' | 'title'> {
  imageSrc: string
  avatarSrc?: string
  avatarFallback: string
  title: string
  description: string
  inputPlaceholder: string
  buttonText: string
  onUploadClick?: () => void
  onSubmit: (username: string) => void
  onSkip?: () => void
  isSubmitting?: boolean
  error?: string
}

const fade: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', damping: 22, stiffness: 240 } },
}

export const OnboardingForm = React.forwardRef<HTMLDivElement, OnboardingFormProps>(
  ({ className, imageSrc, avatarSrc, avatarFallback, title, description, inputPlaceholder,
    buttonText, onUploadClick, onSubmit, onSkip, isSubmitting = false, error, ...props }, ref) => {
    const [username, setUsername] = React.useState('')
    const id = React.useId()
    const reduced = useReducedMotion()
    return (
      <motion.div {...props} ref={ref} initial={reduced ? false : 'hidden'} animate="show"
        variants={{ show: { transition: { staggerChildren: reduced ? 0 : 0.07 } } }}
        className={cn('sw-onboard w-full max-w-md overflow-hidden rounded-2xl border backdrop-blur-lg', className)}>
        <motion.div variants={fade} className="ob-banner">
          <img src={imageSrc} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover"
            onError={event => { event.currentTarget.hidden = true }} />
        </motion.div>
        <div className="space-y-5 p-5 sm:p-8">
          <motion.div variants={fade} className="space-y-2 text-center">
            <h1>{title}</h1>
            <p className="ob-muted text-sm">{description}</p>
          </motion.div>
          <motion.div variants={fade} className="ob-upload flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
            <div className="flex items-center gap-2">
              <Avatar className="size-11">
                {avatarSrc && <AvatarImage src={avatarSrc} alt="Your avatar" className="object-cover" />}
                <AvatarFallback>{avatarFallback}</AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-semibold">Your avatar</p>
                <p className="ob-muted text-xs">PNG or JPG up to 10 MB</p>
              </div>
            </div>
            {onUploadClick && <Button variant="outline" size="sm" disabled={isSubmitting} onClick={onUploadClick}>
              <Upload aria-hidden="true" /> Upload
            </Button>}
          </motion.div>
          <form className="space-y-4" aria-busy={isSubmitting} onSubmit={event => {
            event.preventDefault()
            if (!isSubmitting && username.trim()) onSubmit(username.trim())
          }}>
            <motion.div variants={fade}>
              <label htmlFor={id}>Username</label>
              <div className="relative mt-2">
                <AtSign aria-hidden="true" className="ob-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                <Input id={id} placeholder={inputPlaceholder} value={username}
                  onChange={event => setUsername(event.target.value)} required maxLength={32}
                  pattern={String.raw`[\p{L}\p{N}_][\p{L}\p{M}\p{N}_.]{0,31}`}
                  title="Start with a letter, number or underscore. No spaces or @ sign."
                  autoCapitalize="none" autoComplete="off" spellCheck={false} aria-describedby={id + '-hint'} />
              </div>
              <p className="ob-muted mt-2 text-xs" id={id + '-hint'}>Up to 32 characters. Letters, numbers, underscores and dots.</p>
            </motion.div>
            {error && <p role="alert" className="ob-error text-sm">{error}</p>}
            <motion.div variants={fade} className="grid gap-1">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
                {buttonText}
              </Button>
              {onSkip && <Button variant="ghost" onClick={onSkip}>Skip</Button>}
            </motion.div>
          </form>
        </div>
      </motion.div>
    )
  },
)
OnboardingForm.displayName = 'OnboardingForm'
