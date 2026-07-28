import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from "jose";
import type { Db } from "mongodb";
import type { Env } from "./env";

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const JWKS_TTL_MS = 60 * 60 * 1000;

let cachedJwks: JSONWebKeySet | null = null;
let cachedAt = 0;

async function getGoogleJwks(): Promise<JSONWebKeySet> {
  const now = Date.now();
  if (cachedJwks && now - cachedAt < JWKS_TTL_MS) return cachedJwks;

  const res = await fetch(GOOGLE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Falha ao buscar chaves públicas do Google: ${res.status}`);
  }
  cachedJwks = await res.json();
  cachedAt = now;
  return cachedJwks as JSONWebKeySet;
}

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Valida o ID token do Google enviado como "Authorization: Bearer <token>"
 * e confere se o email está cadastrado (e ativo) na collection `users`.
 * Mantemos a lista de emails autorizados no Mongo (em vez de fixa no código)
 * para permitir liberar/revogar acesso sem novo deploy.
 */
export async function requireUser(
  request: Request,
  env: Env,
  db: Db
): Promise<{ email: string }> {
  const header = request.headers.get("Authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new AuthError(401, "Token de autenticação ausente");
  }

  const jwks = await getGoogleJwks();
  const keySet = createLocalJWKSet(jwks);

  let email: string | null = null;
  try {
    const { payload } = await jwtVerify(match[1], keySet, {
      issuer: GOOGLE_ISSUERS,
      audience: env.GOOGLE_CLIENT_ID,
    });
    if (payload.email_verified === true && typeof payload.email === "string") {
      email = payload.email.toLowerCase();
    }
  } catch {
    throw new AuthError(401, "Token inválido ou expirado");
  }

  if (!email) {
    throw new AuthError(403, "Email do Google não verificado");
  }

  const user = await db
    .collection("users")
    .findOne({ email, active: { $ne: false } });

  if (!user) {
    throw new AuthError(403, "Usuário não autorizado");
  }

  return { email };
}
