/** 32 letters and digits, which nobody could guess. */
export function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const isToken = (text: string): boolean => /^[0-9a-f]{32}$/.test(text)

/** The full address to send people, or null if what was typed is not a web address. */
export function shareLink(address: string, token: string): string | null {
  const typed = address.trim()
  if (!typed) return null
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`)
    if (!url.hostname.includes('.')) return null
    // Pasting the whole link back in should give the same link.
    const path = url.pathname.replace(/\/index\.html$/, '/').replace(/[0-9a-f]{32}\/?$/, '').replace(/\/*$/, '/')
    return `https://${url.host}${path}${token}/`
  } catch {
    return null
  }
}
