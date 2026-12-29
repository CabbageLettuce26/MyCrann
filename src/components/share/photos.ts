import type { Tree } from '../../core/model/types'
import { mediaUrl } from '../Avatar'

/** Free hosts refuse files over 25 MB, and photos grow by a third when written into a page. */
const MOST_BYTES = 15_000_000
const MOST_EACH = 250_000
const SIDES = [1100, 750, 480, 300]

/**
 * Puts small copies of the photos into the tree itself. Drawing them afresh also
 * drops anything hidden in the file, such as where it was taken.
 * Returns how many had to be left out.
 */
export async function embedPhotos(tree: Tree): Promise<{ tree: Tree; leftOut: number }> {
  const all = Object.values(tree.media)
  const allowance = Math.min(MOST_EACH, MOST_BYTES / Math.max(1, all.length))
  const media: Tree['media'] = {}
  let used = 0
  const waiting = [...all]
  const work = async () => {
    for (let item = waiting.shift(); item; item = waiting.shift()) {
      const copy = await smallCopy(mediaUrl(item), allowance).catch(() => null)
      if (!copy || used + copy.length * 0.75 > MOST_BYTES) continue
      used += copy.length * 0.75
      media[item.id] = { ...item, fileName: copy, mimeType: 'image/jpeg' }
    }
  }
  await Promise.all([work(), work(), work()])
  const persons = Object.fromEntries(
    Object.values(tree.persons).map((p) => [
      p.id,
      { ...p, mediaIds: p.mediaIds.filter((id) => media[id]), profileMediaId: p.profileMediaId && media[p.profileMediaId] ? p.profileMediaId : null }
    ])
  )
  return { tree: { ...tree, persons, media }, leftOut: all.length - Object.keys(media).length }
}

async function smallCopy(url: string, allowance: number): Promise<string> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url
  await image.decode()
  let copy = ''
  for (const side of SIDES) {
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    copy = canvas.toDataURL('image/jpeg', 0.8)
    if (copy.length * 0.75 <= allowance) break
  }
  return copy
}
