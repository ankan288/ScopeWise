import { useState } from 'react'
import { OnboardingForm } from '@/components/ui/onboarding-form'

export default function OnboardingFormDemo() {
  const [isSubmitting, setIsSubmitting] = useState(false)
  return (
    <div className="ob-page">
      <OnboardingForm
        imageSrc="https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=960&h=320&q=80"
        avatarSrc="https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=128&h=128"
        avatarFallback="A"
        title="Welcome to ScopeWise"
        description="Add your avatar and pick a username for a quick start."
        inputPlaceholder="username"
        buttonText="Create an account"
        onUploadClick={() => alert('Upload button clicked!')}
        onSubmit={username => {
          setIsSubmitting(true)
          window.setTimeout(() => {
            setIsSubmitting(false)
            alert('Demo account for @' + username + ' created successfully!')
          }, 2000)
        }}
        isSubmitting={isSubmitting}
      />
    </div>
  )
}
