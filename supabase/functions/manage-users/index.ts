// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const keys = [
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
];
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const audit = async (
  admin: any,
  actorId: string,
  actorName: string,
  action: string,
) => {
  await admin
    .from("history")
    .insert({ actor_id: actorId, actor_name: actorName, action });
  await admin.from("notifications").insert({
    type: "system_change",
    title: "Alteração na secretaria",
    content: action,
    sender_id: actorId,
    sender_name: actorName,
  });
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")
    return reply(405, { error: "Método não permitido" });
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return reply(401, { error: "Sessão obrigatória" });
  const url = Deno.env.get("SUPABASE_URL")!,
    anon = Deno.env.get("SUPABASE_ANON_KEY")!,
    service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) return reply(401, { error: "Sessão inválida" });
  const { data: caller } = await admin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (caller?.role !== "principal")
    return reply(403, {
      error: "Somente o Administrador Principal pode gerir contas",
    });
  const { data: principal } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const actorName = principal?.full_name || "Administrador Principal";
  try {
    const body = await req.json();
    if (body.action === "invite") {
      const email = String(body.email || "")
          .trim()
          .toLowerCase(),
        full_name = String(body.full_name || "").trim(),
        role = body.role;
      if (!email || !full_name || !["admin", "normal"].includes(role))
        return reply(400, { error: "Dados de convite inválidos" });
      const permissions = Object.fromEntries(
        Object.entries(body.permissions || {}).filter(
          ([k, v]) => keys.includes(k) && v === true,
        ),
      );
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name },
      });
      if (error) throw error;
      const { error: updateError } = await admin
        .from("profiles")
        .update({ full_name, role, permissions })
        .eq("id", data.user.id);
      if (updateError) throw updateError;
      await audit(
        admin,
        user.id,
        actorName,
        `Convidou ${full_name} como ${role}`,
      );
      return reply(200, { ok: true, user_id: data.user.id });
    }
    if (body.action === "permissions") {
      const userId = String(body.user_id || "");
      if (!userId || userId === user.id)
        return reply(400, { error: "Conta não pode ser alterada" });
      const permissions = Object.fromEntries(
        Object.entries(body.permissions || {}).filter(
          ([k, v]) => keys.includes(k) && v === true,
        ),
      );
      const { data: target } = await admin
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (!target || target.role === "principal")
        return reply(403, { error: "Conta principal protegida" });
      const { error } = await admin
        .from("profiles")
        .update({ permissions })
        .eq("id", userId);
      if (error) throw error;
      await audit(
        admin,
        user.id,
        actorName,
        `Alterou permissões da conta ${userId}`,
      );
      return reply(200, { ok: true });
    }
    if (body.action === "remove") {
      const userId = String(body.user_id || "");
      if (!userId || userId === user.id)
        return reply(400, { error: "Conta não pode ser removida" });
      const { data: target } = await admin
        .from("profiles")
        .select("role,full_name")
        .eq("id", userId)
        .maybeSingle();
      if (!target || target.role === "principal")
        return reply(403, { error: "Conta principal protegida" });
      await audit(
        admin,
        user.id,
        actorName,
        `Removeu a conta ${target.full_name}`,
      );
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
      return reply(200, { ok: true });
    }
    return reply(400, { error: "Ação desconhecida" });
  } catch (error) {
    console.error(error);
    return reply(400, {
      error: error instanceof Error ? error.message : "Falha na operação",
    });
  }
});
