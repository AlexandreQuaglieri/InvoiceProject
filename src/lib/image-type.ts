// Format réel d'une image, lu dans ses premiers octets. Le type annoncé par le
// navigateur ne prouve rien : seuls ces formats sont confiés à sharp.
export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

export function imageType(b: Buffer): ImageType | null {
  const debut = b.toString('latin1', 0, 12)
  if (debut.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (debut.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (debut.startsWith('GIF87a') || debut.startsWith('GIF89a')) return 'image/gif'
  if (debut.startsWith('RIFF') && debut.slice(8) === 'WEBP') return 'image/webp'
  return null
}
