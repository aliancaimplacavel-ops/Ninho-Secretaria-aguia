export const permissionKeys = new Set([
  "addCategory",
  "addDoc",
  "editDoc",
  "deleteDoc",
  "downloadDoc",
  "useTemplate",
  "printDoc",
  "addArchive",
  "removeArchive",
  "scheduleDoc",
  "viewNotifs",
  "publishDoc",
]);

export function can(profile, permission) {
  if (!profile) return false;
  if (profile.role === "principal") return true;
  return profile.role === "admin" && profile.permissions?.[permission] === true;
}

export function requirePermission(profile, permission) {
  if (!can(profile, permission)) {
    const error = new Error(`Permissão ${permission} necessária.`);
    error.status = 403;
    throw error;
  }
}

export function requirePrincipal(profile) {
  if (profile?.role !== "principal" || !profile.is_active) {
    const error = new Error(
      "Somente o Administrador Principal pode executar esta ação.",
    );
    error.status = 403;
    throw error;
  }
}
