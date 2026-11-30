import { requireSupabase } from "./lib/supabase.js";
const db = () => requireSupabase();
export const list = async (table, order = "created_at") => {
  const { data, error } = await db()
    .from(table)
    .select("*")
    .order(order, { ascending: false });
  if (error) throw error;
  return data ?? [];
};
export const save = async (table, values, id) => {
  const query = id
    ? db().from(table).update(values).eq("id", id)
    : db().from(table).insert(values);
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
};
export const remove = async (table, id) => {
  const { error } = await db().from(table).delete().eq("id", id);
  if (error) throw error;
};
export const markRead = async (id) => {
  const { error } = await db()
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id);
  if (error) throw error;
};
export const callAdminFunction = async (body) => {
  const { data, error } = await db().functions.invoke("manage-users", { body });
  if (error) throw error;
  return data;
};
