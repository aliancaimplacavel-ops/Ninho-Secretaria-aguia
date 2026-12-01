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

const encode = (value) => encodeURIComponent(String(value));

export const list = async (table, order = "created_at") =>
  request(`/api/data/${encode(table)}?order=${encode(order)}`);

export const save = async (table, values, id) =>
  request(
    id
      ? `/api/data/${encode(table)}/${encode(id)}`
      : `/api/data/${encode(table)}`,
    {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(values),
    },
  );

export const remove = async (table, id) =>
  request(`/api/data/${encode(table)}/${encode(id)}`, { method: "DELETE" });

export const markRead = async (id) =>
  request(`/api/data/notifications/${encode(id)}`, {
    method: "PUT",
    body: JSON.stringify({ is_read: true }),
  });

export const callAdminFunction = async (body) =>
  request("/api/admin/users", { method: "POST", body: JSON.stringify(body) });
