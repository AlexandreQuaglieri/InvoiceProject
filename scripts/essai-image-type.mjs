// Lancer : node scripts/essai-image-type.mjs
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { imageType } from '../src/lib/image-type.ts'

const point = () => sharp({ create: { width: 4, height: 4, channels: 3, background: '#1e3a5f' } })
for (const f of ['png', 'jpeg', 'gif', 'webp']) {
  const b = await point().toFormat(f).toBuffer()
  assert.equal(imageType(b), `image/${f}`)
  const logo = await sharp(b).resize(500, 500, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
  assert.equal(imageType(logo), 'image/webp')
}
const refuses = [
  await point().avif().toBuffer(),
  await point().tiff().toBuffer(),
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  Buffer.from('<?xml version="1.0"?><svg/>'),
  Buffer.from('RIFF0000WAVE'),
  Buffer.from('\x89PNG', 'latin1'),
  Buffer.alloc(0),
]
for (const b of refuses) assert.equal(imageType(b), null)
console.log(`4 formats acceptés, ${refuses.length} contenus refusés : tout est bon`)
