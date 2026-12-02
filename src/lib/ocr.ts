import { createWorker, type Worker } from 'tesseract.js'
import * as pdfjs from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface PageImage {
  media_type: 'image/jpeg'
  data: string // base64 without prefix
  preview: string // data URL
}

export interface OcrResult {
  text: string
  /** mean OCR confidence 0-100 (100 for PDFs with a genuine text layer) */
  confidence: number
  /** image tiles for the AI step (each ≤ AI_IMAGE_MAX_SIDE) */
  images: PageImage[]
  /** one enhanced preview per page for the review screen */
  previews: string[]
  method: 'pdf-text' | 'ocr' | 'mixed'
  skippedBlankPages: number
}

export type Progress = (msg: string, fraction: number) => void

const AI_IMAGE_MAX_SIDE = 1568
const OCR_TARGET_WIDTH = 2480 // ≈ 300 dpi for A4
const SCAN_IMAGE_MIN_PIXELS = 1_000_000

function canvasFrom(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

/**
 * Make faint print legible for the AI step (not for Tesseract, which does better on the raw page):
 * some labs print abnormal rows in very light gray; after scanning they sit just below paper white.
 * The LUT expands the band [white-45, white-3] to mid/light gray, compresses everything darker,
 * and maps paper to pure white. Measured on SYNLAB 2023 scans: "+ 114 U/l" becomes readable,
 * shaded PäLG table rows stay readable.
 */
export function boostFaint(src: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = src
  const out = canvasFrom(w, h)
  const ctx = out.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(src, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0]++
  let acc = 0
  let white = 255
  const n = d.length / 4
  for (let v = 0; v < 256; v++) {
    acc += hist[v]
    if (acc >= n * 0.8) { white = v; break }
  }
  const lo = Math.max(1, white - 45)
  const hi = Math.max(lo + 1, white - 3)
  const lut = new Uint8ClampedArray(256)
  for (let v = 0; v < 256; v++) {
    lut[v] = v >= hi ? 255 : v >= lo ? 60 + ((v - lo) / (hi - lo)) * 170 : (v * 60) / lo
  }
  for (let i = 0; i < d.length; i += 4) {
    const o = lut[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0]
    d[i] = d[i + 1] = d[i + 2] = o
  }
  ctx.putImageData(img, 0, 0)
  return out
}

/** True if (almost) nothing is printed on the page. */
function isBlank(c: HTMLCanvasElement): boolean {
  const s = canvasFrom(200, (200 * c.height) / c.width)
  const ctx = s.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(c, 0, 0, s.width, s.height)
  const d = ctx.getImageData(0, 0, s.width, s.height).data
  let dark = 0
  for (let i = 0; i < d.length; i += 4) if (d[i] < 200) dark++
  return dark / (d.length / 4) < 0.002
}

function toJpeg(c: HTMLCanvasElement, quality = 0.82): PageImage {
  const url = c.toDataURL('image/jpeg', quality)
  return { media_type: 'image/jpeg', data: url.split(',')[1], preview: url }
}

/**
 * Split a page into horizontal tiles so each tile fits AI_IMAGE_MAX_SIDE without losing
 * resolution (a whole A4 page scaled to 1568 px is too coarse for small print).
 */
function toAiTiles(src: HTMLCanvasElement): PageImage[] {
  const scale = Math.min(1, AI_IMAGE_MAX_SIDE / src.width)
  const w = src.width * scale
  const fullH = src.height * scale
  const tiles = Math.max(1, Math.ceil(fullH / (AI_IMAGE_MAX_SIDE * 0.95)))
  const overlap = tiles > 1 ? 60 : 0
  const step = (fullH - overlap) / tiles
  const out: PageImage[] = []
  for (let t = 0; t < tiles; t++) {
    const y0 = t * step
    const h = Math.min(fullH - y0, step + overlap)
    const c = canvasFrom(w, h)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(src, 0, y0 / scale, src.width, h / scale, 0, 0, c.width, c.height)
    out.push(toJpeg(c))
  }
  return out
}

function previewOf(src: HTMLCanvasElement): string {
  const scale = Math.min(1, 1000 / src.width)
  const c = canvasFrom(src.width * scale, src.height * scale)
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.7)
}

async function imageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const longSide = Math.max(bmp.width, bmp.height)
  const scale = longSide < 2000 ? 2000 / longSide : Math.min(1, 3600 / longSide)
  const c = canvasFrom(bmp.width * scale, bmp.height * scale)
  const ctx = c.getContext('2d')!
  ctx.filter = 'grayscale(1)'
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c
}

async function pdfPageText(page: pdfjs.PDFPageProxy): Promise<string> {
  const content = await page.getTextContent()
  let out = ''
  for (const item of content.items) {
    if (!('str' in item)) continue
    out += item.str
    out += item.hasEOL ? '\n' : ' '
  }
  return out.replace(/[ \t]+\n/g, '\n').trim()
}

/** A page is a scan if it paints a large raster image. Its text layer (if any) comes from the scanner's own OCR and is unreliable. */
async function isScannedPage(page: pdfjs.PDFPageProxy): Promise<boolean> {
  const ops = await page.getOperatorList()
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject) {
      const args = ops.argsArray[i] as unknown[]
      const w = Number(args?.[1]) || 0
      const h = Number(args?.[2]) || 0
      if (w * h >= SCAN_IMAGE_MIN_PIXELS) return true
    }
  }
  return false
}

async function renderPdfPage(page: pdfjs.PDFPageProxy, targetWidth: number): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: targetWidth / base.width })
  const c = canvasFrom(viewport.width, viewport.height)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  await page.render({ canvasContext: ctx, canvas: c, viewport }).promise
  return c
}

/**
 * Text extraction over all files.
 * - Digital PDFs: text layer is used directly.
 * - Scanned PDFs and photos: page is rendered at ~300 dpi and OCR'd with Tesseract (German).
 * Blank pages are skipped. Every page also yields faint-boosted image tiles for the optional AI step.
 */
export async function extractText(files: File[], onProgress: Progress): Promise<OcrResult> {
  const texts: string[] = []
  const images: PageImage[] = []
  const previews: string[] = []
  const confidences: number[] = []
  let usedPdfText = false
  let usedOcr = false
  let skippedBlankPages = 0
  let worker: Worker | null = null
  let currentStep = 0
  let totalSteps = files.length

  const getWorker = async () => {
    if (!worker) {
      onProgress('Lade Texterkennung (Deutsch)…', currentStep / totalSteps)
      const base = `${window.location.origin}/ocr`
      worker = await createWorker('deu', 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: base,
        langPath: `${base}/lang`,
        logger: (m) => {
          if (m.status === 'recognizing text') {
            onProgress(`Texterkennung Seite ${currentStep + 1}/${totalSteps}…`, (currentStep + m.progress) / totalSteps)
          }
        },
      })
      await worker.setParameters({ preserve_interword_spaces: '1' })
    }
    return worker
  }

  const handleRaster = async (raw: HTMLCanvasElement) => {
    if (isBlank(raw)) { skippedBlankPages++; return }
    const w = await getWorker()
    const { data } = await w.recognize(raw)
    confidences.push(data.confidence)
    usedOcr = true
    texts.push(data.text)
    const boosted = boostFaint(raw)
    images.push(...toAiTiles(boosted))
    previews.push(previewOf(boosted))
  }

  try {
    for (const file of files) {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
        totalSteps += pdf.numPages - 1
        for (let p = 1; p <= pdf.numPages; p++) {
          onProgress(`PDF Seite ${p}/${pdf.numPages}…`, currentStep / totalSteps)
          const page = await pdf.getPage(p)
          const scanned = await isScannedPage(page)
          const text = scanned ? '' : await pdfPageText(page)
          if (!scanned && text.replace(/\s/g, '').length > 80) {
            texts.push(text)
            confidences.push(100)
            usedPdfText = true
            const c = await renderPdfPage(page, 1600)
            images.push(...toAiTiles(c))
            previews.push(previewOf(c))
          } else {
            await handleRaster(await renderPdfPage(page, OCR_TARGET_WIDTH))
          }
          currentStep++
        }
      } else if (file.type.startsWith('image/')) {
        await handleRaster(await imageFileToCanvas(file))
        currentStep++
      } else {
        throw new Error(`Dateityp nicht unterstützt: ${file.name}`)
      }
    }
  } finally {
    if (worker) await (worker as Worker).terminate()
  }

  onProgress('Texterkennung abgeschlossen', 1)
  const confidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 0
  return {
    text: texts.join('\n\n----- Seite -----\n\n'),
    confidence,
    images,
    previews,
    method: usedPdfText && usedOcr ? 'mixed' : usedPdfText ? 'pdf-text' : 'ocr',
    skippedBlankPages,
  }
}
