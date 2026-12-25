// Sanitisation des redirections d'authentification (fix open-redirect).
// Fonction PURE — importable client ET serveur. N'autorise que des destinations
// internes : un chemin relatif `/...` (jamais `//...`) ou une URL absolue de
// MÊME origine. Tout le reste retombe sur le fallback.
export function sanitizeRedirect(
  raw: string | null | undefined,
  origin: string,
  fallback = '/dashboard'
): string {
  if (!raw) return fallback

  // Chemin relatif commençant par `/`, ou URL absolue. Dans les deux cas on
  // analyse comme le fera le navigateur : `\`, tabulations et `..` compris.
  try {
    const url = raw.startsWith('/') ? new URL(raw, origin) : new URL(raw)
    // Un chemin `//hôte` serait relu comme une autre adresse : refusé.
    if (url.origin === new URL(origin).origin && !url.pathname.startsWith('//')) {
      return `${url.pathname}${url.search}${url.hash}`
    }
  } catch {
    // raw n'est pas une URL valide → fallback
  }

  return fallback
}
