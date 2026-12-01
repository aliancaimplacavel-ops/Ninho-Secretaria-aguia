import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "webdev_app_session";
const STATE_COOKIE = "ninho_oauth_state";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const secureCookie =
  process.env.NODE_ENV === "production" || process.env.MANUS_PROJECT_ID;
const cookieOptions = `Path=/; HttpOnly; SameSite=None${secureCookie ? "; Secure" : ""}`;

function cookieValue(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return "";
      }
    }
  }
  return "";
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function signJwt(claims) {
  const secret = process.env.MANUS_JWT_SECRET;
  if (!secret)
    throw new Error("A chave de sessão do projeto não está disponível.");
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify(claims));
  const input = `${header}.${payload}`;
  const signature = createHmac("sha256", secret)
    .update(input)
    .digest("base64url");
  return `${input}.${signature}`;
}

export function verifyProjectJwt(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const secret = process.env.MANUS_JWT_SECRET;
  const appId = process.env.MANUS_PROJECT_ID;
  if (!secret || !appId) return null;
  const input = `${parts[0]}.${parts[1]}`;
  const expected = createHmac("sha256", secret).update(input).digest();
  let actual;
  try {
    actual = Buffer.from(parts[2], "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return null;
  try {
    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    );
    const claims = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    if (
      header.alg !== "HS256" ||
      claims.appId !== appId ||
      typeof claims.openId !== "string"
    )
      return null;
    if (
      !Number.isFinite(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000)
    )
      return null;
    return claims;
  } catch {
    return null;
  }
}

export function setSessionCookie(res, identity) {
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({
    openId: identity.openId,
    appId: process.env.MANUS_PROJECT_ID,
    name: identity.name || "",
    iat: now,
    exp: now + SESSION_SECONDS,
  });
  res.append(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieOptions}; Max-Age=${SESSION_SECONDS}`,
  );
}

export function clearSessionCookie(res) {
  res.append("Set-Cookie", `${COOKIE_NAME}=; ${cookieOptions}; Max-Age=0`);
}

function oauthApiUrl(method) {
  const base = process.env.MANUS_OAUTH_API_URL;
  if (!base) throw new Error("O serviço de autenticação não está disponível.");
  return `${base.replace(/\/$/, "")}/webdev.v1.WebDevAuthPublicService/${method}`;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(payload.message || "Falha na autenticação.");
  return payload;
}

export async function exchangeCode(code, redirectUri) {
  const clientId = process.env.MANUS_PROJECT_ID;
  if (!clientId)
    throw new Error("O identificador de login do projeto não está disponível.");
  return postJson(oauthApiUrl("ExchangeToken"), {
    clientId,
    grantType: "authorization_code",
    code,
    redirectUri,
  });
}

export async function getUserInfo(accessToken) {
  return postJson(oauthApiUrl("GetUserInfo"), { accessToken });
}

export async function getUserInfoWithJwt(jwtToken) {
  return postJson(oauthApiUrl("GetUserInfoWithJwt"), {
    jwtToken,
    projectId: process.env.MANUS_PROJECT_ID,
  });
}

const invalidOriginError = () =>
  Object.assign(new Error("Origem de login inválida."), { status: 403 });

function parseBrowserOrigin(value) {
  if (typeof value !== "string") throw invalidOriginError();
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw invalidOriginError();
  }
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.origin !== value ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    throw invalidOriginError();
  }
  return parsed.origin;
}

function publicOrigin(req) {
  const forwardedHost = req.get("x-forwarded-host");
  const host = String(forwardedHost || req.get("host") || "")
    .split(",")[0]
    .trim();
  const forwardedProto = req.get("x-forwarded-proto");
  const protocol = String(forwardedProto || (req.secure ? "https" : "http"))
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (
    !host ||
    !["http", "https"].includes(protocol) ||
    /[\r\n\s/@?#]/.test(host)
  ) {
    throw invalidOriginError();
  }
  let parsed;
  try {
    parsed = new URL(`${protocol}://${host}`);
  } catch {
    throw invalidOriginError();
  }
  if (parsed.host !== host || parsed.username || parsed.password)
    throw invalidOriginError();
  return parsed.origin;
}

export function startOAuth(req, res, requestedOrigin) {
  const portal = process.env.MANUS_OAUTH_PORTAL_URL;
  const appId = process.env.MANUS_PROJECT_ID;
  if (!portal || !appId)
    throw new Error("O login não está configurado no servidor.");
  const browserOrigin = parseBrowserOrigin(requestedOrigin);
  const requestOrigin = parseBrowserOrigin(req.get("origin"));
  if (browserOrigin !== requestOrigin || browserOrigin !== publicOrigin(req)) {
    throw Object.assign(new Error("Origem de login não autorizada."), {
      status: 403,
    });
  }
  const redirectUri = `${browserOrigin}/api/auth/callback`;
  const nonce = randomBytes(24).toString("base64url");
  const stateValue = randomBytes(32).toString("base64url");
  const state = Buffer.from(
    JSON.stringify({ redirectUri, nonce, stateValue }),
  ).toString("base64");
  res.append(
    "Set-Cookie",
    `${STATE_COOKIE}=${encodeURIComponent(JSON.stringify({ stateValue, nonce, redirectUri }))}; ${cookieOptions}; Max-Age=600`,
  );
  const url = new URL(`${portal.replace(/\/$/, "")}/app-auth`);
  url.searchParams.set("appId", appId);
  url.searchParams.set("redirectUri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("responseType", "code");
  res.json({ authorizationUrl: url.toString() });
}

export function validateOAuthState(req, returnedState) {
  if (!returnedState) return null;
  let state;
  try {
    state = JSON.parse(Buffer.from(returnedState, "base64").toString("utf8"));
  } catch {
    return null;
  }
  let storedState;
  try {
    storedState = JSON.parse(cookieValue(req, STATE_COOKIE));
  } catch {
    return null;
  }
  if (
    !storedState?.stateValue ||
    !storedState?.nonce ||
    state.stateValue !== storedState.stateValue ||
    state.nonce !== storedState.nonce ||
    state.redirectUri !== storedState.redirectUri
  )
    return null;
  try {
    const callback = new URL(storedState.redirectUri);
    if (
      !["http:", "https:"].includes(callback.protocol) ||
      callback.username ||
      callback.password ||
      callback.pathname !== "/api/auth/callback" ||
      callback.search ||
      callback.hash ||
      callback.href !== storedState.redirectUri
    )
      return null;
  } catch {
    return null;
  }
  return { redirectUri: storedState.redirectUri };
}

export function clearOAuthStateCookie(res) {
  res.append("Set-Cookie", `${STATE_COOKIE}=; ${cookieOptions}; Max-Age=0`);
}

export function readSessionClaims(req) {
  const token =
    cookieValue(req, COOKIE_NAME) || cookieValue(req, "app_session_id");
  return verifyProjectJwt(token);
}
