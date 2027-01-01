import { useRef, useState } from 'react'
import type { AuthUser } from './AuthPages'
import { profileKey } from './localProfile'
import { OnboardingForm } from '@/components/ui/onboarding-form'

async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file)
  try {
    const size = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 192
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image processing unavailable')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 192, 192)
    ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2,
      size, size, 0, 0, 192, 192)
    return canvas.toDataURL('image/jpeg', 0.87)
  } finally { bitmap.close() }
}

export default function SignupOnboarding({ user, done }: { user: AuthUser; done: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [avatar, setAvatar] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function select(file: File) {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError('Choose a PNG or JPG up to 10 MB.')
      return
    }
    setBusy(true)
    setError('')
    try { setAvatar(await thumbnail(file)) }
    catch { setError('Could not read that image. Try another PNG or JPG.') }
    finally { setBusy(false) }
  }
  function save(username: string) {
    try {
      localStorage.setItem(profileKey(user.id), JSON.stringify({ username, avatar }))
    } catch {
      setError('Browser storage is unavailable. Skip to continue without saving.')
      return
    }
    done()
  }
  return (
    <main className="ob-page">
      <input hidden type="file" ref={input} accept="image/png,image/jpeg" aria-label="Choose avatar"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void select(file)
        }} />
      <OnboardingForm
        imageSrc="https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=960&h=320&q=80"
        avatarSrc={avatar}
        avatarFallback={user.full_name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'S'}
        title="Welcome to ScopeWise"
        description="Your account is ready. Choose a username and optional photo for this browser only."
        inputPlaceholder="your_username"
        buttonText={busy ? 'Preparing photo…' : 'Save and continue'}
        onUploadClick={() => input.current?.click()}
        onSubmit={save}
        onSkip={done}
        isSubmitting={busy}
        error={error}
      />
    </main>
  )
}
