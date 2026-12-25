// Deux comptes appellent la porte MCP au même instant, avec le même numéro de
// demande : chacun doit recevoir sa propre réponse. Fausse base, locale.
// Lancer : node scripts/essai-mcp-separation.mjs
import http from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

// Lit le TypeScript du projet sans construire l'application.
const SRC = new URL('../src/', import.meta.url)
registerHooks({
  resolve(nom, ctx, suite) {
    if (nom.startsWith('@/') || (nom.startsWith('.') && ctx.parentURL?.startsWith(SRC.href))) {
      const but = nom.startsWith('@/') ? new URL(nom.slice(2), SRC) : new URL(nom, ctx.parentURL)
      for (const fin of ['', '.ts', '.tsx', '/index.ts']) {
        const p = fileURLToPath(but.href + fin)
        if (/\.tsx?$/.test(p) && existsSync(p)) return { url: pathToFileURL(p).href, shortCircuit: true }
      }
    }
    return suite(nom, ctx)
  },
  load(url, ctx, suite) {
    if (!url.startsWith(SRC.href) || !/\.tsx?$/.test(url)) return suite(url, ctx)
    const source = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

const COMPTES = ['alpha', 'beta']
let lent = 'alpha'
const jeton = (c) => `mcp_at_${c}`
const empreinte = (t) => createHash('sha256').update(t).digest('hex')

const base = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const vaut = (k) => (url.searchParams.get(k) ?? '').replace(/^eq\./, '')
  let ligne = null
  if (url.pathname.endsWith('/mcp_oauth_tokens')) {
    const c = COMPTES.find((x) => empreinte(jeton(x)) === vaut('access_token_hash'))
    if (c) ligne = { user_id: c, access_token_expires_at: '2099-01-01T00:00:00Z', scope: 'mcp' }
  } else if (url.pathname.endsWith('/companies')) {
    await new Promise((r) => setTimeout(r, vaut('user_id') === lent ? 400 : 200))
    ligne = { id: vaut('user_id'), user_id: vaut('user_id'), name: `Entreprise ${vaut('user_id')}` }
  }
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(ligne ? [ligne] : []))
})
await new Promise((r) => base.listen(0, '127.0.0.1', r))
process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${base.address().port}`
process.env.SUPABASE_SERVICE_ROLE_KEY = 'essai'
console.log = () => {}

const routes = {
  '/mcp': (await import('../src/app/mcp/route.ts')).POST,
  '/mcp/mcp': (await import('../src/app/mcp/[transport]/route.ts')).POST,
}
async function demande(chemin, compte, method, params) {
  const r = await Promise.race([
    routes[chemin](
      new Request(`http://localhost${chemin}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(compte ? { authorization: `Bearer ${jeton(compte)}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
    ).then(async (x) => `${x.status} ${await x.text()}`),
    new Promise((r) => setTimeout(() => r('SANS RÉPONSE'), 3000)),
  ])
  return r
}

let rates = 0
const verifie = (nom, ok, detail = '') => {
  if (!ok) rates++
  process.stdout.write(`${ok ? 'ok   ' : 'RATÉ '} ${nom}${ok ? '' : ` : ${detail.slice(0, 200)}`}\n`)
}
const INIT = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } }
const ENTREPRISE = { name: 'get_company', arguments: {} }
for (const chemin of Object.keys(routes)) {
  const i = await demande(chemin, 'alpha', 'initialize', INIT)
  verifie(`${chemin} : connexion`, i.includes('"serverInfo"'), i)
  const l = await demande(chemin, 'alpha', 'tools/list', {})
  verifie(`${chemin} : liste des outils`, l.includes('"get_company"'), l)
  verifie(`${chemin} : refus sans jeton`, (await demande(chemin, null, 'tools/list', {})).startsWith('401'))
  verifie(`${chemin} : refus d'un faux jeton`, (await demande(chemin, 'inconnu', 'tools/list', {})).startsWith('401'))
  for (lent of COMPTES) {
  const [a, b] = await Promise.all(COMPTES.map((c) => demande(chemin, c, 'tools/call', ENTREPRISE)))
  verifie(`${chemin} : alpha reçoit alpha, ${lent} plus lent`, a.includes('Entreprise alpha') && !a.includes('beta'), a)
  verifie(`${chemin} : beta reçoit beta, ${lent} plus lent`, b.includes('Entreprise beta') && !b.includes('alpha'), b)
  }
}
process.stdout.write(rates ? `${rates} raté(s)\n` : 'Tout est bon\n')
process.exit(rates ? 1 : 0)
