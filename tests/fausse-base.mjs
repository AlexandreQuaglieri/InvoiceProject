// Fausse base Supabase, en mémoire, données fictives, sur 127.0.0.1 seulement.
// Usage : node tests/fausse-base.mjs [port]
import http from 'node:http'
import { createHash, randomUUID } from 'node:crypto'

const PORT = Number(process.argv[2] || 54872)
const USER = '22222222-2222-4222-8222-222222222222'
const h = (v) => createHash('sha256').update(v).digest('hex')
const dans = (s) => new Date(Date.now() + s * 1000).toISOString()
const T = {
  mcp_oauth_clients: [{ id: 'c0', client_id: 'mcp_existant', client_name: 'Déjà connectée', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }],
  mcp_oauth_codes: [],
  // Un accès délivré avant la correction : il doit continuer à marcher.
  mcp_oauth_tokens: [{ id: 't0', client_id: 'mcp_existant', user_id: USER, scope: 'mcp', access_token_hash: h('mcp_at_ancien'), refresh_token_hash: h('mcp_rt_ancien'), access_token_expires_at: dans(3600), refresh_token_expires_at: dans(86400) }],
  companies: [{ id: 'e1', user_id: USER, name: 'Société Fictive <b>test</b>', siret: '00000000000000' }],
}
let panne = null // table à faire échouer, posée par /_panne?table=…
const lire = (r) => new Promise((k) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => k(b)) })

http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), b = await lire(q)
  const out = (s, j) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(j)) }
  if (u.pathname === '/auth/v1/user')
    return (q.headers.authorization || '').includes('jeton-fictif')
      ? out(200, { id: USER, aud: 'authenticated', email: 'personne@exemple.test' })
      : out(401, { msg: 'non' })
  if (u.pathname === '/auth/v1/token') {
    // Connexion par mot de passe de la personne fictive.
    const d = JSON.parse(b || '{}')
    if (d.password !== 'mot-de-passe-fictif') return out(400, { error_code: 'invalid_credentials', msg: 'non' })
    const exp = Math.floor(Date.now() / 1000) + 3600
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const user = { id: USER, aud: 'authenticated', email: 'personne@exemple.test' }
    return out(200, { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: USER, exp })}.jeton-fictif`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user })
  }
  if (u.pathname === '/rest/v1/rpc/check_rate_limit') return out(200, true)
  if (u.pathname === '/_etat') return out(200, T)
  if (u.pathname === '/_panne') { panne = u.searchParams.get('table'); return out(200, {}) }
  const t = u.pathname.split('/').pop()
  if (t === panne) return out(500, { code: 'XX000', message: 'panne simulée' })
  // Lecture lente des codes : deux échanges simultanés lisent tous deux le code.
  if (q.method === 'GET' && t === 'mcp_oauth_codes') await new Promise((k) => setTimeout(k, 300))
  T[t] ??= []
  const garde = (o) => [...u.searchParams].every(([k, v]) =>
    ['select', 'limit', 'order', 'offset', 'columns'].includes(k) || !v.startsWith('eq.') || String(o[k]) === v.slice(3))
  let L
  if (q.method === 'POST') { const o = { id: randomUUID(), ...JSON.parse(b) }; T[t].push(o); L = [o] }
  else if (q.method === 'PATCH') { L = T[t].filter(garde); L.forEach((o) => Object.assign(o, JSON.parse(b))) }
  else if (q.method === 'DELETE') { L = T[t].filter(garde); T[t] = T[t].filter((o) => !L.includes(o)) }
  else L = T[t].filter(garde)
  if ((q.headers.accept || '').includes('pgrst.object'))
    return L.length === 1 ? out(200, L[0]) : out(406, { code: 'PGRST116', details: `The result contains ${L.length} rows`, message: 'x' })
  out(200, L)
}).listen(PORT, '127.0.0.1', () => console.log(`fausse base prête sur ${PORT}`))
