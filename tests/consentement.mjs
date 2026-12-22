// Essais de l'écran d'accord OAuth, contre une copie LOCALE et la fausse base.
// 1. node tests/fausse-base.mjs 54872            (à relancer avant chaque passage)
// 2. next dev -p 3998 avec des variables fictives pointant sur cette base
// 3. node tests/consentement.mjs http://localhost:3998   (Node 24 : importe du TypeScript)
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { isAllowedRedirectUri, isRegisteredRedirectUri, openConsent, sealConsent } from '../src/lib/mcp/consent.ts'
import { sanitizeRedirect } from '../src/lib/auth/redirect.ts'

const B = process.argv[2] || 'http://localhost:3998'
assert.match(new URL(B).hostname, /^(localhost|127\.0\.0\.1)$/, 'copie locale seulement')
let n = 0
const ok = (nom, vrai) => { assert.ok(vrai, nom); console.log(`ok ${++n} ${nom}`) }

// --- Fonctions seules ---
process.env.SUPABASE_SERVICE_ROLE_KEY = 'secret-d-essai'
const demande = { clientId: 'c', redirectUri: 'https://x.test/r', codeChallenge: 'd', scope: 'mcp', state: null, resource: null }
const s1 = sealConsent('u1', demande)
ok('sceau relu par la bonne personne', openConsent(s1, 'u1')?.clientId === 'c')
ok('sceau refusé pour une autre personne', openConsent(s1, 'u2') === null)
const vraiNow = Date.now
Date.now = () => vraiNow() + 301_000
ok('sceau refusé après 5 minutes', openConsent(s1, 'u1') === null)
Date.now = vraiNow
process.env.SUPABASE_SERVICE_ROLE_KEY = 'autre-secret'
ok("sceau d'un autre secret refusé", openConsent(s1, 'u1') === null)
for (const u of ['http://localhost.pirate.test/x', 'http://pirate.test/x', 'http://pirate.test/claude.ai', 'javascript:alert(1)', 'https://a:b@x.test/', 'https://x.test/#f', 'cursor://localhost/x'])
  ok(`adresse interdite : ${u}`, !isAllowedRedirectUri(u))
const local = ['http://localhost:8080/callback']
ok('cet ordinateur : autre port admis', isRegisteredRedirectUri(local, 'http://localhost:51234/callback'))
ok('cet ordinateur : autre chemin refusé', !isRegisteredRedirectUri(local, 'http://localhost:8080/autre'))
ok('cet ordinateur : autre hôte refusé', !isRegisteredRedirectUri(local, 'http://localhost.pirate.test:8080/callback'))
ok('site distant : autre port refusé', !isRegisteredRedirectUri(['https://x.test/r'], 'https://x.test:8443/r'))
ok('site distant : préfixe identique refusé', !isRegisteredRedirectUri(['https://x.test/r'], 'https://x.test/r2'))
const O = 'https://app.test'
for (const u of ['https://pirate.test/', '//pirate.test', '/\t/pirate.test', '/\\pirate.test', `${O}//pirate.test`, '/..//pirate.test'])
  ok(`retour après connexion refusé : ${JSON.stringify(u)}`, sanitizeRedirect(u, O) === '/dashboard')
ok('retour après connexion vers notre écran', sanitizeRedirect(`${O}/oauth/authorize?a=1`, O) === '/oauth/authorize?a=1')

// --- Parcours complet ---
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const USER = '22222222-2222-4222-8222-222222222222'
const exp = Math.floor(Date.now() / 1000) + 3600
const jeton = `${b64({ alg: 'HS256' })}.${b64({ sub: USER, exp })}.jeton-fictif`
const cookie = 'sb-127-auth-token=base64-' + b64({ access_token: jeton, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: USER } })

const post = (p, body, headers = {}) => fetch(B + p, { method: 'POST', redirect: 'manual', headers, body })
const json = (p, o, h = {}) => post(p, JSON.stringify(o), { 'content-type': 'application/json', ...h })
const inscrire = (uri, nom = 'Essai') => json('/oauth/register', { redirect_uris: [uri], client_name: nom })
const voir = (params, h = { cookie }) => fetch(`${B}/oauth/authorize?${new URLSearchParams(params)}`, { redirect: 'manual', headers: h })
const mcp = async (acces, method, params) => {
  const r = await json('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { accept: 'application/json, text/event-stream', authorization: `Bearer ${acces}` })
  return { status: r.status, texte: await r.text() }
}

for (const u of ['http://localhost.pirate.test/x', 'http://pirate.test/claude.ai', 'javascript:alert(1)'])
  ok(`enregistrement refusé : ${u}`, (await inscrire(u)).status === 400)
ok('enregistrement claude.ai admis', (await inscrire('https://claude.ai/api/mcp/auth_callback')).status === 201)

const RET = 'https://tiers.exemple.test/retour'
const { client_id } = await (await inscrire(RET, '<img src=x onerror=alert(1)>')).json()
ok('enregistrement ouvert toujours possible', !!client_id)
const verifier = randomBytes(32).toString('hex')
const p = { response_type: 'code', client_id, redirect_uri: RET, state: 'etat&1', code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') }

const sansRenvoi = async (params) => { const r = await voir(params); return r.status === 400 && !r.headers.get('location') }
ok('client inconnu : aucun renvoi', await sansRenvoi({ ...p, client_id: 'inconnu', response_type: 'x', redirect_uri: 'https://pirate.exemple.test/' }))
ok('adresse non enregistrée : aucun renvoi', await sansRenvoi({ ...p, response_type: 'x', redirect_uri: 'https://pirate.exemple.test/' }))
ok('sans PKCE, adresse non enregistrée : aucun renvoi', await sansRenvoi({ ...p, code_challenge: '', redirect_uri: 'https://pirate.exemple.test/' }))
ok('type de réponse inconnu : page d’erreur, aucun renvoi', await sansRenvoi({ ...p, response_type: 'x' }))
ok('sans PKCE : page d’erreur, aucun renvoi', await sansRenvoi({ ...p, code_challenge: '' }))
let r

r = await voir(p, {})
const connexion = new URL(r.headers.get('location'))
ok('sans session : connexion, avec retour sur cet écran', r.status === 307 && connexion.pathname === '/login' && new URL(connexion.searchParams.get('oauth_redirect')).pathname === '/oauth/authorize')

r = await voir(p)
const html = await r.text()
ok('lien ouvert par une personne connectée : un écran, aucun renvoi', r.status === 200 && !r.headers.get('location'))
ok('destination, compte et entreprise affichés', html.includes('tiers.exemple.test') && html.includes('personne@exemple.test') && html.includes('Fictive'))
ok('nom et entreprise neutralisés', !html.includes('<img') && !html.includes('<b>') && html.includes('&#60;img'))
ok('écran interdit dans un cadre', r.headers.get('x-frame-options') === 'DENY' && r.headers.get('content-security-policy').includes("frame-ancestors 'none'"))
ok('suppression annoncée clairement', html.includes('y compris envoyées ou payées'))
const BASE = process.env.FAUSSE_BASE || 'http://127.0.0.1:54872'
await fetch(`${BASE}/_panne?table=companies`)
r = await voir(p)
const enPanne = await r.text()
await fetch(`${BASE}/_panne`)
ok('erreur de base : page d’erreur, pas « Aucune »', r.status === 500 && !enPanne.includes('Aucune pour le moment') && !enPanne.includes('name="consent"'))
r = await voir(p)
ok('écran jamais en cache', r.headers.get('cache-control').includes('no-store'))
const sceau = html.match(/name="consent" value="([^"]+)"/)[1]

const envoyer = (champs, h = {}) => post('/oauth/authorize', new URLSearchParams(champs), { cookie, origin: B, ...h })
const oui = { consent: sceau, decision: 'autoriser' }
ok('envoi depuis un autre site refusé', (await envoyer(oui, { origin: 'https://pirate.test' })).status === 403)
ok('envoi avec origine nulle refusé', (await envoyer(oui, { origin: 'null' })).status === 403)
ok('envoi sans origine refusé', (await post('/oauth/authorize', new URLSearchParams(oui), { cookie })).status === 403)
ok('envoi sans session refusé', (await envoyer(oui, { cookie: '' })).status === 401)
ok('envoi sans sceau refusé', (await envoyer({ decision: 'autoriser' })).status === 400)
ok('sceau modifié refusé', (await envoyer({ ...oui, consent: 'x' + sceau })).status === 400)
ok("le sceau ne sert pas de jeton d'accès", (await mcp(sceau, 'tools/list')).status === 401)

r = await envoyer({ consent: sceau, decision: 'refuser' })
let l = new URL(r.headers.get('location'))
ok('refuser : access_denied, aucun code', r.status === 303 && l.searchParams.get('error') === 'access_denied' && !l.searchParams.get('code') && l.searchParams.get('state') === 'etat&1')
ok('sans décision : refus', new URL((await envoyer({ consent: sceau })).headers.get('location')).searchParams.get('error') === 'access_denied')

r = await envoyer(oui)
l = new URL(r.headers.get('location'))
const code = l.searchParams.get('code')
ok('autoriser : code envoyé à la bonne adresse', r.status === 303 && l.origin + l.pathname === RET && !!code && l.searchParams.get('state') === 'etat&1')
const echange = { grant_type: 'authorization_code', code, redirect_uri: RET, client_id, code_verifier: verifier }
const deux = await Promise.all([json('/oauth/token', echange), json('/oauth/token', echange)])
ok('deux échanges simultanés : un seul accès', deux.map((x) => x.status).sort().join() === '200,400')
r = deux.find((x) => x.status === 200)
const t = await r.json()
ok('le code donne un accès', !!t.access_token)
ok('le code ne sert pas deux fois', (await json('/oauth/token', echange)).status === 400)
let m = await mcp(t.access_token, 'tools/list')
ok("après l'accord, les outils répondent", m.status === 200 && m.texte.includes('list_invoices'))
r = await json('/oauth/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id })
ok('renouvellement du nouvel accès', r.status === 200)

// Claude Code : enregistré sur un port, revient sur un autre.
const cc = await (await inscrire('http://localhost:40001/callback', 'Claude Code')).json()
const pc = { ...p, client_id: cc.client_id, redirect_uri: 'http://localhost:40002/callback' }
r = await voir(pc)
const h2 = await r.text()
ok('localhost à port variable : écran affiché', r.status === 200 && h2.includes('localhost:40002'))
r = await envoyer({ consent: h2.match(/name="consent" value="([^"]+)"/)[1], decision: 'autoriser' })
l = new URL(r.headers.get('location'))
r = await json('/oauth/token', { ...echange, client_id: cc.client_id, redirect_uri: pc.redirect_uri, code: l.searchParams.get('code') })
ok('localhost à port variable : accès obtenu', l.port === '40002' && r.status === 200)

ok('lien administrateur refusé si aucun administrateur désigné', (await fetch(`${B}/api/notifications/admin-link`, { redirect: 'manual', headers: { cookie } })).status === 403)

// Accès délivrés avant la correction.
m = await mcp('mcp_at_ancien', 'tools/call', { name: 'get_company', arguments: {} })
ok('un accès existant marche encore', m.status === 200 && m.texte.includes('Fictive'))
r = await json('/oauth/token', { grant_type: 'refresh_token', refresh_token: 'mcp_rt_ancien', client_id: 'mcp_existant' })
const t2 = await r.json()
ok('un renouvellement existant marche encore', r.status === 200 && (await mcp(t2.access_token, 'tools/list')).status === 200)
console.log(`${n} contrôles réussis`)
