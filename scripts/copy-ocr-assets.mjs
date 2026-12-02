// Copies Tesseract worker, wasm core and German language data into public/ocr so OCR runs without any third-party CDN.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const out = 'public/ocr'
mkdirSync(join(out, 'lang'), { recursive: true })

const tjsDist = join(dirname(require.resolve('tesseract.js/package.json')), 'dist')
copyFileSync(join(tjsDist, 'worker.min.js'), join(out, 'worker.min.js'))

const coreDir = dirname(require.resolve('tesseract.js-core/package.json'))
for (const f of readdirSync(coreDir)) {
  if (/^tesseract-core.*lstm\.wasm\.js$/.test(f) || /^tesseract-core.*lstm\.(js|wasm)$/.test(f)) copyFileSync(join(coreDir, f), join(out, f))
}

const deuDir = dirname(require.resolve('@tesseract.js-data/deu/package.json'))
copyFileSync(join(deuDir, '4.0.0_best_int', 'deu.traineddata.gz'), join(out, 'lang', 'deu.traineddata.gz'))
console.log('OCR assets copied to', out)
