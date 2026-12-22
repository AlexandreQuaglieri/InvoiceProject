// Accord explicite avant d'émettre un code d'autorisation OAuth.
//
// L'enregistrement d'une application est ouvert (RFC 7591) : la session seule ne
// suffit donc pas. La demande affichée est scellée (HMAC, courte, liée à la
// personne) : le formulaire renvoie exactement ce qui a été montré, et un autre
// site ne peut ni lire ni fabriquer ce sceau. Aucune table supplémentaire.

import { createHmac, timingSafeEqual } from 'crypto'

export const CONSENT_TTL_SECONDS = 300

export interface ConsentRequest {
  clientId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  state: string | null
  resource: string | null
}

// Clé dérivée d'un secret serveur déjà présent, réservée à cet usage.
function sign(body: string): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY manquante')
  const key = createHmac('sha256', secret).update('oauth-consent-v1').digest()
  return createHmac('sha256', key).update(body).digest()
}

export function sealConsent(userId: string, req: ConsentRequest): string {
  const exp = Math.floor(Date.now() / 1000) + CONSENT_TTL_SECONDS
  const body = Buffer.from(JSON.stringify({ sub: userId, exp, req })).toString('base64url')
  return `${body}.${sign(body).toString('base64url')}`
}

// La demande scellée, ou null si le sceau est faux, expiré ou émis pour une autre personne.
export function openConsent(token: string, userId: string): ConsentRequest | null {
  const [body, mac, extra] = token.split('.')
  if (!body || !mac || extra !== undefined) return null
  const expected = sign(body)
  const given = Buffer.from(mac, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  const data = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
    sub: string
    exp: number
    req: ConsentRequest
  }
  if (data.sub !== userId || data.exp * 1000 <= Date.now()) return null
  return data.req
}

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']

function parse(value: unknown): URL | null {
  if (typeof value !== 'string') return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

const isLoopback = (url: URL) => url.protocol === 'http:' && LOOPBACK.includes(url.hostname)

// Adresses de retour admises : https, ou http vers cet ordinateur (hôte exact).
export function isAllowedRedirectUri(value: unknown): value is string {
  const url = parse(value)
  if (!url || url.username || url.password || url.hash) return false
  return url.protocol === 'https:' || isLoopback(url)
}

// Comparaison à l'identique. Seule exception (RFC 8252 §7.3) : vers cet
// ordinateur, le port peut changer d'un lancement à l'autre (Claude Code).
export function isRegisteredRedirectUri(registered: string[], asked: string): boolean {
  if (!isAllowedRedirectUri(asked)) return false
  if (registered.includes(asked)) return true
  const wanted = new URL(asked)
  if (!isLoopback(wanted)) return false
  return registered.some((uri) => {
    const url = parse(uri)
    if (!url || !isAllowedRedirectUri(uri) || !isLoopback(url)) return false
    url.port = wanted.port
    return url.href === wanted.href
  })
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

// Pages de l'autorisation : jamais en cache, jamais affichées dans un autre site.
export const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  // Pas de form-action : Chrome l'applique aussi au renvoi vers l'application.
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  // same-origin (et non no-referrer) : sinon le navigateur envoie « Origin: null » au POST.
  'Referrer-Policy': 'same-origin',
}

const STYLE = `body{font-family:system-ui,sans-serif;max-width:32rem;margin:2rem auto;padding:0 1rem;color:#1f2937;background:#f9fafb;line-height:1.5}
.card{border:1px solid #e5e7eb;border-radius:12px;padding:1.5rem;background:#fff}h1{font-size:1.25rem;margin-top:0}
dt{color:#6b7280;font-size:.875rem}dd{margin:0 0 .75rem;font-weight:600;overflow-wrap:anywhere}
small{display:block;font-weight:400;color:#6b7280}.note{background:#fef3c7;border-radius:8px;padding:.75rem;font-size:.9rem}
form{display:flex;gap:.75rem;margin-top:1.25rem}button{flex:1;min-height:44px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer;border:1px solid #6b7280;background:#fff;color:#1f2937}
button.ok{background:#1d4ed8;border-color:#1d4ed8;color:#fff;animation:arme 1s step-end}
/* Un double-clic commencé sur la page précédente ne doit pas autoriser. Le clavier reste utilisable. */
@keyframes arme{from{pointer-events:none}to{pointer-events:auto}}`

function page(title: string, body: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main class="card">${body}</main></body></html>`
}

export function errorHtml(message: string): string {
  return page('Erreur OAuth', `<h1>Erreur d'autorisation</h1><p>${escapeHtml(message)}</p>`)
}

export function consentPage(p: {
  clientName: string | null
  redirectUri: string
  companyName: string | null
  account: string
  sealed: string
}): string {
  const url = new URL(p.redirectUri)
  const destination = url.protocol === 'http:' ? `un programme sur cet ordinateur (${url.host})` : url.host
  // La liste suit les outils de src/lib/mcp/handler.ts : la tenir à jour avec eux.
  return page(
    'Autoriser une application',
    `<h1>Autoriser cette application&nbsp;?</h1>
<dl><dt>L'accès sera envoyé à</dt><dd>${escapeHtml(destination)}<small>${escapeHtml(p.redirectUri)}</small></dd>
<dt>Nom donné par l'application (non vérifié)</dt><dd>${escapeHtml((p.clientName || 'Sans nom').slice(0, 80))}</dd>
<dt>Votre compte</dt><dd>${escapeHtml(p.account)}</dd>
<dt>Entreprise</dt><dd>${escapeHtml(p.companyName || 'Aucune pour le moment')}</dd></dl>
<p>Elle pourra, en votre nom&nbsp;:</p>
<ul><li>lire vos clients, factures, devis, chiffres d'affaires et la fiche de votre entreprise&nbsp;;</li>
<li>créer des clients, des factures et des devis, et convertir un devis en facture&nbsp;;</li>
<li>changer le statut des factures et des devis&nbsp;;</li>
<li>supprimer des factures, y compris envoyées ou payées, après les avoir remises en brouillon.</li></ul>
<p>L'accès reste ouvert tant que l'application s'en sert (il s'éteint après 30 jours sans usage).</p>
<p class="note">Vous n'avez rien demandé, ou vous ne reconnaissez pas l'adresse&nbsp;? Refusez.</p>
<form method="post" action="/oauth/authorize"><input type="hidden" name="consent" value="${escapeHtml(p.sealed)}">
<button name="decision" value="refuser">Refuser</button><button class="ok" name="decision" value="autoriser">Autoriser</button></form>`
  )
}
