import type { Tree } from '../model/types'

/** Turns a tree into text for a web page, locked with a password if there is one. */

/** As advised by OWASP for PBKDF2 with SHA-256. Makes guessing passwords slow. */
const ROUNDS = 600_000
export const MIN_PASSWORD = 10

interface Packed {
  version: 1
  /** Only when it is locked. */
  lock?: { salt: string; iv: string; rounds: number }
  data: string
}

export async function pack(tree: Tree, password: string): Promise<string> {
  const bytes = await through(new TextEncoder().encode(JSON.stringify(tree)), new CompressionStream('gzip'))
  if (!password) return JSON.stringify({ version: 1, data: toBase64(bytes) } satisfies Packed)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ROUNDS), bytes)
  const lock = { salt: toBase64(salt), iv: toBase64(iv), rounds: ROUNDS }
  return JSON.stringify({ version: 1, lock, data: toBase64(new Uint8Array(locked)) } satisfies Packed)
}

export const isLocked = (text: string): boolean => Boolean((JSON.parse(text) as Packed).lock)

/** Returns null if the password is wrong. */
export async function unpack(text: string, password = ''): Promise<Tree | null> {
  const { lock, data } = JSON.parse(text) as Packed
  let bytes = fromBase64(data)
  if (lock) {
    const key = await keyFrom(password, fromBase64(lock.salt), lock.rounds)
    try {
      bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(lock.iv) }, key, bytes))
    } catch {
      return null
    }
  }
  return JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip')))) as Tree
}

async function keyFrom(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  // The same password can be typed as different bytes on different devices.
  const typed = new TextEncoder().encode(password.trim().normalize('NFKC'))
  const base = await crypto.subtle.importKey('raw', typed, 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}

function toBase64(bytes: Uint8Array): string {
  const parts: string[] = []
  // A multiple of three, so that the pieces join without padding. Too many at once overflows.
  for (let i = 0; i < bytes.length; i += 30_000) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 30_000))))
  return parts.join('')
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
