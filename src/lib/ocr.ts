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
  /** mean OCR confidence 0-100 (100 for PDFs with a text layer) */
  confidence: number
  images: PageImage[]
  method: 'pdf-text' | 'ocr' | 'mixed'
}

export type Progress = (msg: string, fraction: number) => void

const AI_IMAGE_MAX_SIDE = 1568
const OCR_MIN_SIDE = 2000

function canvasFrom(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return c
}

function toAiImage(src: HTMLCanvasElement): PageImage {
  const scale = Math.min(1, AI_IMAGE_MAX_SIDE / Math.max(src.width, src.height))
  const c = canvasFrom(src.width * scale, src.height * scale)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(src, 0, 0, c.width, c.height)
  const url = c.toDataURL('image/jpeg', 0.85)
  return { media_type: 'image/jpeg', data: url.split(',')[1], preview: url }
}

async function imageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  // upscale small photos a bit for Tesseract, cap huge ones
  const longSide = Math.max(bmp.width, bmp.height)
  const scale = longSide < OCR_MIN_SIDE ? OCR_MIN_SIDE / longSide : Math.min(1, 3500 / longSide)
  const c = canvasFrom(bmp.width * scale, bmp.height * scale)
  const ctx = c.getContext('2d')!
  ctx.filter = 'grayscale(1) contrast(1.15)'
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

async function renderPdfPage(page: pdfjs.PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale })
  const c = canvasFrom(viewport.width, viewport.height)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  await page.render({ canvasContext: ctx, canvas: c, viewport }).promise
  return c
}

/** Run text extraction over all files. PDFs with a text layer skip OCR; scans and photos go through Tesseract (German). */
export async function extractText(files: File[], onProgress: Progress): Promise<OcrResult> {
  const texts: string[] = []
  const images: PageImage[] = []
  const confidences: number[] = []
  let usedPdfText = false
  let usedOcr = false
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

  const ocrCanvas = async (c: HTMLCanvasElement) => {
    const w = await getWorker()
    const { data } = await w.recognize(c)
    confidences.push(data.confidence)
    usedOcr = true
    return data.text
  }

  try {
    for (const file of files) {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
        totalSteps += pdf.numPages - 1
        for (let p = 1; p <= pdf.numPages; p++) {
          onProgress(`PDF Seite ${p}/${pdf.numPages}…`, currentStep / totalSteps)
          const page = await pdf.getPage(p)
          const text = await pdfPageText(page)
          if (text.replace(/\s/g, '').length > 80) {
            texts.push(text)
            confidences.push(100)
            usedPdfText = true
            images.push(toAiImage(await renderPdfPage(page, 1.5)))
          } else {
            const c = await renderPdfPage(page, 3)
            texts.push(await ocrCanvas(c))
            images.push(toAiImage(c))
          }
          currentStep++
        }
      } else if (file.type.startsWith('image/')) {
        const c = await imageFileToCanvas(file)
        texts.push(await ocrCanvas(c))
        images.push(toAiImage(c))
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
    method: usedPdfText && usedOcr ? 'mixed' : usedPdfText ? 'pdf-text' : 'ocr',
  }
}
