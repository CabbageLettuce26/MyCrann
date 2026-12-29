import { isImage, mediaUrl } from '../Avatar'
import type { Id, Media, Tree } from '../../core/model/types'

/** Turns a chart on screen into SVG text that needs nothing else: no styles, no linked files. */

const SVG = 'http://www.w3.org/2000/svg'

export function captureChart(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const originals = [svg, ...svg.querySelectorAll<SVGElement>('*')]
  const copies = [copy, ...copy.querySelectorAll<SVGElement>('*')]
  const unwanted: Element[] = []
  /** The same classes always give the same colours, and working them out is slow. */
  const colours = new Map<string, [string, string][]>()

  copies.forEach((element, i) => {
    const original = originals[i]!
    if (element.tagName === 'title' || element.dataset.export === 'hide' || element.getAttribute('stroke') === 'transparent') {
      unwanted.push(element)
      return
    }
    // Colours come from the theme, so they are written in as they look now.
    if (element.hasAttribute('class')) {
      const classes = original.getAttribute('class')!
      let chosen = colours.get(classes)
      if (!chosen) {
        const style = getComputedStyle(original)
        chosen = (['fill', 'stroke'] as const)
          .filter((name) => new RegExp(`(^|\\s)${name}-`).test(classes))
          .map((name) => [name, style[name]])
        colours.set(classes, chosen)
      }
      for (const [name, colour] of chosen) element.setAttribute(name, colour)
    }
    // Cards are placed by style so that they can glide. Files need it as an attribute.
    const moved = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(element.style.transform)
    if (moved) element.setAttribute('transform', `translate(${moved[1]} ${moved[2]})`)
    for (const { name } of [...element.attributes]) {
      if (/^(class|style|role|tabindex|data-.*|aria-.*)$/.test(name)) element.removeAttribute(name)
    }
  })
  unwanted.forEach((element) => element.remove())
  const text = new XMLSerializer().serializeToString(copy)
  // Only the inside: the finished sheet has an SVG element of its own.
  return text.slice(text.indexOf('>') + 1, text.lastIndexOf('</svg>')).replaceAll(` xmlns="${SVG}"`, '')
}

/** Large enough for a card printed at 300 dots an inch. */
const PHOTO_PIXELS = 320
const photos = new Map<string, Promise<string>>()

/** Small square copies of the profile photos, ready to be written into a file. */
export async function photoCopies(tree: Tree, personIds: Iterable<Id>): Promise<Map<Id, string>> {
  const wanted = new Map<Id, Media>()
  for (const id of personIds) {
    const media = tree.media[tree.persons[id]?.profileMediaId ?? '']
    if (media && isImage(media)) wanted.set(media.id, media)
  }
  const copies = new Map<Id, string>()
  for (const media of wanted.values()) {
    let copy = photos.get(media.fileName)
    if (!copy) {
      copy = shrink(mediaUrl(media))
      photos.set(media.fileName, copy)
    }
    // A missing photo should not stop the chart being printed.
    const url = await copy.catch(() => photos.delete(media.fileName) && '')
    if (url) copies.set(media.id, url)
  }
  return copies
}

async function shrink(url: string): Promise<string> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  canvas.width = canvas.height = Math.min(PHOTO_PIXELS, side)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}
