export type LocalProfile = { username: string; avatar?: string }

export function profileKey(id: string) {
  return 'scopewise.profile.' + id
}

export function readProfile(id: string): LocalProfile | null {
  try {
    const profile = JSON.parse(localStorage.getItem(profileKey(id)) || 'null')
    if (typeof profile?.username !== 'string' || !profile.username || profile.username.length > 32) return null
    return {
      username: profile.username,
      avatar: typeof profile.avatar === 'string' && profile.avatar.startsWith('data:image/jpeg;base64,')
        ? profile.avatar : undefined,
    }
  } catch { return null }
}
