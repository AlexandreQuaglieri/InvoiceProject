import { createHash, randomBytes } from 'crypto'

// ============ TOKENS API LEGACY ============

// Génère un nouveau token API MCP
export function generateMCPToken(userId: string): string {
  const secret = randomBytes(32).toString('base64url')
  return `mcp_live_${userId}_${secret}`
}

// Hash le token pour stockage sécurisé
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

// ============ OAUTH ============

// Génère un client_id unique
export function generateClientId(): string {
  return `mcp_${randomBytes(16).toString('hex')}`
}

// Génère un client_secret
export function generateClientSecret(): string {
  return randomBytes(32).toString('hex')
}

// Génère un code d'autorisation
export function generateAuthCode(): string {
  return randomBytes(32).toString('hex')
}

// Génère un access token
export function generateAccessToken(): string {
  return `mcp_at_${randomBytes(32).toString('hex')}`
}

// Génère un refresh token
export function generateRefreshToken(): string {
  return `mcp_rt_${randomBytes(32).toString('hex')}`
}

// Hash SHA256
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

// Vérifie le code_challenge PKCE (S256)
export function verifyPKCE(codeVerifier: string, codeChallenge: string): boolean {
  const hash = createHash('sha256').update(codeVerifier).digest('base64url')
  return hash === codeChallenge
}
