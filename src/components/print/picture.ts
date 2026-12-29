import { crc32 } from './crc'

export const MAX_SIDE = 32_000
export const MAX_AREA = 260_000_000

export const canDraw = (width: number, height: number): boolean =>
  width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_AREA

/** Draws an SVG as a PNG or JPEG of exactly this many pixels. */
export async function drawPicture(svg: string, width: number, height: number, type: 'png' | 'jpeg', dpi: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This picture is too large to make. Try a PDF instead.')
    context.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, `image/${type}`, 0.93))
    if (!blob) throw new Error('This picture is too large to make. Try a PDF instead.')
    return withDpi(new Uint8Array(await blob.arrayBuffer()), type, dpi)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Records the resolution in the file, so that it prints at the right size. */
export function withDpi(bytes: Uint8Array, type: 'png' | 'jpeg', dpi: number): Uint8Array {
  if (type === 'jpeg') {
    // The JFIF header: unit 1 is dots per inch, then across and down.
    if (bytes[2] === 0xff && bytes[3] === 0xe0) bytes.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13)
    return bytes
  }
  const perMetre = Math.round(dpi / 0.0254)
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4) // pHYs
  view.setUint32(8, perMetre)
  view.setUint32(12, perMetre)
  chunk[16] = 1
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  // Straight after the first chunk, which is always 25 bytes behind the 8-byte signature.
  const result = new Uint8Array(bytes.length + chunk.length)
  result.set(bytes.subarray(0, 33))
  result.set(chunk, 33)
  result.set(bytes.subarray(33), 33 + chunk.length)
  return result
}
