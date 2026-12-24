// Turns the screenshots, PDFs or text someone chose, pasted or shared into text for parseBooking.
// Screenshots are read on the device itself, so nothing is sent anywhere.
import { cleanText, type PageLink } from './parseBooking'

export interface Confirmation {
  text: string
  links: PageLink[]
  /** A PDF's text again, one entry per block, with side-by-side columns kept apart. */
  blocks?: string[]
}

const BLOCKS = 'address,article,blockquote,div,footer,h1,h2,h3,h4,h5,h6,header,li,p,section,table,td,th,tr'

/** The copied page behind a paste, which keeps the listing link. */
export function readHtml(html: string): Confirmation {
  // DOMParser never runs scripts or loads images.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const links = [...doc.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute('href')!, text: a.textContent ?? '' }))
  doc.querySelectorAll('script,style,head,title').forEach((x) => x.remove())
  doc.querySelectorAll('br').forEach((x) => x.replaceWith('\n'))
  doc.querySelectorAll(BLOCKS).forEach((x) => { x.prepend('\n'); x.append('\n') })
  return { text: cleanText(doc.body.textContent ?? ''), links }
}

interface Piece { x: number; y: number; w: number; h: number; s: string }

/** Pieces back into lines: same height on the page, left to right. */
function toLines(pieces: Piece[]): string {
  const rows: { y: number; parts: Piece[] }[] = []
  for (const p of pieces) {
    const row = rows.find((r) => Math.abs(r.y - p.y) < 3)
    if (row) row.parts.push(p)
    else rows.push({ y: p.y, parts: [p] })
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')).join('\n')
}

/** Splits a page at its clear gaps, columns first, so a hotel's address isn't mixed up with the dates beside it. */
function toBlocks(pieces: Piece[]): string[] {
  const split = (start: (p: Piece) => number, size: (p: Piece) => number, min: number): Piece[][] => {
    const sorted = [...pieces].sort((a, b) => start(a) - start(b))
    const groups: Piece[][] = []
    let end = -Infinity
    for (const p of sorted) {
      if (start(p) - end > min) groups.push([])
      groups.at(-1)!.push(p)
      end = Math.max(end, start(p) + size(p))
    }
    return groups
  }
  const columns = split((p) => p.x, (p) => p.w, 14)
  if (columns.length > 1) return columns.flatMap(toBlocks)
  const bands = split((p) => p.y, (p) => p.h, 10).reverse()
  return bands.length > 1 ? bands.flatMap(toBlocks) : [toLines(pieces)]
}

async function readPdf(file: File): Promise<Confirmation> {
  // The legacy build also runs on phones whose browser is a few versions behind.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await task.promise
  const lines: string[] = []
  const blocks: string[] = []
  const links: PageLink[] = []
  for (let n = 1; n <= Math.min(pdf.numPages, 10); n++) {
    const page = await pdf.getPage(n)
    const pieces = (await page.getTextContent()).items.flatMap((it): Piece[] => 'str' in it && it.str.trim()
      ? [{ x: it.transform[4] as number, y: it.transform[5] as number, w: it.width, h: it.height, s: it.str }] : [])
    lines.push(toLines(pieces))
    if (pieces.length) blocks.push(...toBlocks(pieces))
    for (const a of await page.getAnnotations()) if (a.url) links.push({ href: a.url, text: '' })
  }
  await task.destroy()
  const text = cleanText(lines.join('\n'))
  // Booking.com leaves the confirmation number out of its printout, but names the file after it.
  const named = file.name.match(/(?:confirmation|booking|reservation)\D{0,5}(\d{9,11})(?!\d)/i)?.[1]
  return { text: named && text.length >= 40 ? `${text}\nConfirmation number: ${named}` : text, links, blocks: blocks.map(cleanText) }
}

/** Grey, dark text on a light ground, and big enough to read: what the text reader does best with. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file)
  const scale = Math.min(img.width < 1000 ? 2 : 1, 8000 / img.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = px.data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) sum += d[i] = d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114
  const dark = sum / (d.length / 4) < 110
  for (let i = 0; i < d.length; i += 4) { const v = dark ? 255 - d[i]! : d[i]!; d[i] = d[i + 1] = d[i + 2] = v }
  ctx.putImageData(px, 0, 0)
  return canvas
}

async function readScreenshots(files: File[], onProgress?: (done: number) => void): Promise<Confirmation> {
  const [{ createWorker, OEM }, worker, core] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
  ])
  let n = 0
  const starting = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: new URL(worker.default, location.href).href, corePath: new URL(core.default, location.href).href, workerBlobURL: false, langPath: `${location.origin}/ocr`,
    logger: (m) => { if (m.status === 'recognizing text') onProgress?.((n + m.progress) / files.length) },
  })
  // It can fail to start without saying so, so don't wait for ever.
  const reader = await Promise.race([starting, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 90_000))])
  try {
    const texts: string[] = []
    for (const f of files) { texts.push((await reader.recognize(await prepare(f))).data.text); n++ }
    return { text: cleanText(texts.join('\n')), links: [] }
  } finally { await reader.terminate() }
}

const isImage = (f: File) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)

export async function readFiles(files: File[], onProgress?: (done: number) => void): Promise<Confirmation> {
  const images = files.filter(isImage)
  if (images.length) return readScreenshots(images, onProgress).catch(() => { throw new Error("We couldn't read that screenshot. Check your connection and try again, or paste the text instead.") })
  const file = files[0]!
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await readPdf(file).catch(() => { throw new Error("We couldn't open that PDF. Try a screenshot of it instead.") })
    if (pdf.text.length < 40) throw new Error('That PDF has no text in it. Try a screenshot of it instead.')
    return pdf
  }
  throw new Error("We can't read that kind of file. Use a screenshot or a PDF.")
}

const SHARE_CACHE = 'shared-confirmation'

/** Picks up what Android's Share menu sent, saved by public/sw.js, and clears it. */
export async function takeShared(): Promise<{ text: string; files: File[] } | null> {
  if (!('caches' in window)) return null
  const cache = await caches.open(SHARE_CACHE)
  const text = (await (await cache.match('/shared/text'))?.text()) ?? ''
  const files: File[] = []
  for (let i = 0; ; i++) {
    const r = await cache.match(`/shared/file/${i}`)
    if (!r) break
    files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('X-Name') ?? 'screenshot'), { type: r.headers.get('Content-Type') ?? '' }))
  }
  await caches.delete(SHARE_CACHE)
  return text || files.length ? { text, files } : null
}
