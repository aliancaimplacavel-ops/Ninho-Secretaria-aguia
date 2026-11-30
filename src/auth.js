import { requireSupabase } from "./lib/supabase.js";

export async function signIn(email, password) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw error;
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("id, full_name, role, permissions")
    .eq("id", data.user.id)
    .single();
  if (profileError) {
    await client.auth.signOut();
    throw new Error(
      "Conta sem perfil ativo. Fale com o Administrador Principal.",
    );
  }
  return { user: data.user, profile };
}

export async function getCurrentProfile() {
  const client = requireSupabase();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  const { data, error } = await client
    .from("profiles")
    .select("id, full_name, role, permissions")
    .eq("id", user.id)
    .single();
  if (error) throw error;
  return { user, profile: data };
}

export async function signOut() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export function can(profile, permission) {
  if (!profile) return false;
  if (profile.role === "principal") return true;
  return profile.role === "admin" && profile.permissions?.[permission] === true;
}
