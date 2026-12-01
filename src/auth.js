async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(payload?.error || "Não foi possível concluir a operação.");
  return payload;
}

export async function startLogin() {
  const payload = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ origin: window.location.origin }),
  });
  if (!payload?.authorizationUrl)
    throw new Error("Não foi possível iniciar o acesso.");
  window.location.assign(payload.authorizationUrl);
}

export async function getCurrentProfile() {
  return request("/api/auth/session");
}

export async function signOut() {
  await request("/api/auth/logout", { method: "POST", body: "{}" });
}

export function can(profile, permission) {
  if (!profile) return false;
  if (profile.role === "principal") return true;
  return profile.role === "admin" && profile.permissions?.[permission] === true;
}
