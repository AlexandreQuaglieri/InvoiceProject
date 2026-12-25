import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateAuthCode, hashToken } from '@/lib/mcp/oauth'
import {
  PAGE_HEADERS,
  consentPage,
  errorHtml,
  isRegisteredRedirectUri,
  openConsent,
  sealConsent,
} from '@/lib/mcp/consent'
import { getBaseUrl } from '@/lib/base-url'
import * as svc from '@/lib/services'

// OAuth 2.1 Authorization Endpoint.
// GET : vérifie la demande et affiche l'écran d'accord. Rien n'est émis.
// POST : la personne décide ; un code n'est créé que sur « Autoriser ».

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const clientId = searchParams.get('client_id')
  const redirectUri = searchParams.get('redirect_uri')
  const responseType = searchParams.get('response_type')
  const scope = searchParams.get('scope') || 'mcp'
  const state = searchParams.get('state')
  const codeChallenge = searchParams.get('code_challenge')
  const codeChallengeMethod = searchParams.get('code_challenge_method')
  const resource = searchParams.get('resource')

  if (!clientId) {
    return errorPage('client_id est requis')
  }
  if (!redirectUri) {
    return errorPage('redirect_uri est requis')
  }

  // D'abord le client et son adresse : aucun renvoi avant cette vérification.
  const client = await findClient(clientId)
  if (!client) {
    return errorPage('Client non trouvé')
  }
  if (!isRegisteredRedirectUri(client.redirect_uris, redirectUri)) {
    return errorPage('redirect_uri non autorisé')
  }

  // Pas de renvoi ici : l'enregistrement est libre, un simple lien ne doit
  // jamais faire repartir le navigateur vers l'application.
  if (responseType !== 'code') {
    return errorPage('Type de réponse non pris en charge (attendu\u00a0: code).')
  }
  if (!codeChallenge || codeChallengeMethod !== 'S256') {
    return errorPage('PKCE avec S256 est requis.')
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    // Revenir sur cet écran après la connexion
    const oauthParams = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: responseType,
      scope,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      ...(state && { state }),
      ...(resource && { resource }),
    })

    const baseUrl = getBaseUrl()
    const loginUrl = new URL('/login', baseUrl)
    loginUrl.searchParams.set('oauth_redirect', `${baseUrl}/oauth/authorize?${oauthParams.toString()}`)

    return NextResponse.redirect(loginUrl)
  }

  const company = await svc.company.findName(createAdminClient(), user.id)
  if (!company.ok) {
    console.error('[oauth/authorize] lecture de l\'entreprise', company.error)
    return errorPage('Impossible de lire votre entreprise. Réessayez dans un instant.', 500)
  }
  const sealed = sealConsent(user.id, { clientId, redirectUri, codeChallenge, scope, state, resource })

  return new NextResponse(
    consentPage({
      clientName: client.client_name,
      redirectUri,
      companyName: company.data,
      account: user.email || user.id,
      sealed,
    }),
    { headers: PAGE_HEADERS }
  )
}

export async function POST(request: NextRequest) {
  if (!comesFromOurPage(request)) {
    return errorPage("Demande refusée\u00a0: elle ne vient pas de l'écran d'autorisation.", 403)
  }

  const form = await request.formData().catch((e: unknown) => {
    console.error('[oauth/authorize] formulaire illisible', e)
    return null
  })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return errorPage('Session terminée. Reconnectez-vous, puis recommencez depuis votre application.', 401)
  }

  const sealed = form?.get('consent')
  const req = typeof sealed === 'string' ? openConsent(sealed, user.id) : null
  if (!req) {
    return errorPage('Demande expirée ou invalide. Recommencez depuis votre application.')
  }

  // L'application a pu être retirée depuis l'affichage.
  const client = await findClient(req.clientId)
  if (!client || !isRegisteredRedirectUri(client.redirect_uris, req.redirectUri)) {
    return errorPage('Client non trouvé')
  }

  if (form?.get('decision') !== 'autoriser') {
    return refusalRedirect(req.redirectUri, req.state)
  }

  const code = generateAuthCode()
  const { error } = await createAdminClient()
    .from('mcp_oauth_codes')
    .insert({
      code_hash: hashToken(code),
      client_id: req.clientId,
      user_id: user.id,
      redirect_uri: req.redirectUri,
      scope: req.scope,
      code_challenge: req.codeChallenge,
      code_challenge_method: 'S256',
      resource: req.resource,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(), // 10 minutes
    })

  if (error) {
    console.error('Error saving auth code:', error)
    return errorPage('Erreur serveur. Recommencez depuis votre application.', 500)
  }

  const callbackUrl = new URL(req.redirectUri)
  callbackUrl.searchParams.set('code', code)
  if (req.state) {
    callbackUrl.searchParams.set('state', req.state)
  }

  return redirectAway(callbackUrl)
}

async function findClient(clientId: string) {
  const { data, error } = await createAdminClient()
    .from('mcp_oauth_clients')
    .select('client_name, redirect_uris')
    .eq('client_id', clientId)
    .maybeSingle()
  if (error) console.error('[oauth/authorize] lecture du client', error)
  return data as { client_name: string | null; redirect_uris: string[] } | null
}

// Le formulaire doit venir de notre propre page. On compare à l'hôte servi (et
// non à la seule URL publique) : l'ancien domaine répond encore sur /oauth.
function comesFromOurPage(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || !URL.canParse(origin)) return false
  return new URL(origin).host === host
}

function errorPage(message: string, status = 400) {
  return new NextResponse(errorHtml(message), { status, headers: PAGE_HEADERS })
}

// 303 : le navigateur repart en GET et ne renvoie jamais le formulaire à l'application.
function redirectAway(url: URL) {
  const response = NextResponse.redirect(url, 303)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

// Seul renvoi d'erreur vers l'application : après un clic sur « Refuser ».
function refusalRedirect(redirectUri: string, state: string | null) {
  const url = new URL(redirectUri)
  url.searchParams.set('error', 'access_denied')
  url.searchParams.set('error_description', 'Accès refusé')
  if (state) {
    url.searchParams.set('state', state)
  }
  return redirectAway(url)
}
