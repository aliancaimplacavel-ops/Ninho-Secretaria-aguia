import express from "express";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, query } from "./db.js";
import {
  clearOAuthStateCookie,
  clearSessionCookie,
  exchangeCode,
  getUserInfo,
  getUserInfoWithJwt,
  readSessionClaims,
  setSessionCookie,
  startOAuth,
  validateOAuthState,
} from "./auth.js";
import {
  can,
  permissionKeys,
  requirePermission,
  requirePrincipal,
} from "./permissions.js";
import { runMigrations } from "./migrate.js";

const app = express();
const isDevApi = process.env.NINHO_DEV_API === "1";
const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const staticDir = path.join(rootDir, "dist");
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
app.use(express.json({ limit: "1mb", strict: true }));

const permittedTables = new Set([
  "categories",
  "documents",
  "schedules",
  "notifications",
  "history",
  "profiles",
  "settings",
]);
const orderColumns = new Set(["created_at", "updated_at", "due_date"]);
const tableNames = new Set([...permittedTables]);
const trimmed = (value, max, field) => {
  if (typeof value !== "string")
    throw Object.assign(new Error(`${field} inválido.`), { status: 400 });
  const result = value.trim();
  if (!result || result.length > max)
    throw Object.assign(new Error(`${field} inválido.`), { status: 400 });
  return result;
};
const validId = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 191;
const jsonObject = (value) => {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && !Array.isArray(value) ? value : {};
};
const publicProfile = (row) => ({
  id: row.id,
  full_name: row.full_name,
  email: row.email,
  role: row.role,
  permissions: jsonObject(row.permissions),
  created_at: row.created_at,
  is_active: Boolean(row.is_active),
});

async function ensureProfile(identity) {
  const openId = String(identity.openId || "");
  if (!validId(openId))
    throw Object.assign(new Error("Identidade de conta inválida."), {
      status: 401,
    });
  const fullName =
    String(identity.name || "Usuário")
      .trim()
      .slice(0, 255) || "Usuário";
  const email =
    String(identity.email || "")
      .trim()
      .toLowerCase()
      .slice(0, 320) || null;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO profiles (id, full_name, email, role, permissions, is_active)
       VALUES (?, ?, ?, 'normal', JSON_OBJECT(), TRUE)
       ON DUPLICATE KEY UPDATE
         full_name = IF(full_name = 'Usuário' AND VALUES(full_name) <> '', VALUES(full_name), full_name),
         email = COALESCE(email, VALUES(email))`,
      [openId, fullName, email],
    );
    const [rows] = await connection.execute(
      "SELECT * FROM profiles WHERE id = ? FOR UPDATE",
      [openId],
    );
    let profile = rows[0];
    const principalEmail = String(process.env.NINHO_PRINCIPAL_EMAIL || "")
      .trim()
      .toLowerCase();
    if (
      principalEmail &&
      email &&
      email === principalEmail &&
      profile.role !== "principal" &&
      profile.is_active
    ) {
      const [principals] = await connection.execute(
        "SELECT id FROM profiles WHERE role = 'principal' AND is_active = TRUE LIMIT 1 FOR UPDATE",
      );
      if (!principals.length) {
        await connection.execute(
          "UPDATE profiles SET role = 'principal' WHERE id = ?",
          [openId],
        );
        const [updated] = await connection.execute(
          "SELECT * FROM profiles WHERE id = ?",
          [openId],
        );
        profile = updated[0];
      }
    }
    await connection.commit();
    if (!profile?.is_active)
      throw Object.assign(
        new Error("Esta conta não está habilitada para acessar o portal."),
        { status: 403 },
      );
    return publicProfile(profile);
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function loadProfileFromClaims(claims) {
  let rows = await query("SELECT * FROM profiles WHERE id = ? LIMIT 1", [
    claims.openId,
  ]);
  if (!rows.length) {
    const info = await getUserInfoWithJwt(claims.rawToken);
    await ensureProfile(info);
    rows = await query("SELECT * FROM profiles WHERE id = ? LIMIT 1", [
      claims.openId,
    ]);
  }
  if (!rows.length || !rows[0].is_active)
    throw Object.assign(
      new Error("Esta conta não está habilitada para acessar o portal."),
      { status: 403 },
    );
  return publicProfile(rows[0]);
}

function requireSession(req, res, next) {
  Promise.resolve()
    .then(async () => {
      const token = (() => {
        const raw = req.headers.cookie || "";
        const found = raw
          .split(";")
          .map((part) => part.trim())
          .find(
            (part) =>
              part.startsWith("webdev_app_session=") ||
              part.startsWith("app_session_id="),
          );
        if (!found) return "";
        try {
          return decodeURIComponent(found.slice(found.indexOf("=") + 1));
        } catch {
          return "";
        }
      })();
      const claims = readSessionClaims(req);
      if (!claims)
        throw Object.assign(new Error("Sessão necessária."), { status: 401 });
      claims.rawToken = token;
      req.profile = await loadProfileFromClaims(claims);
      req.identity = {
        openId: claims.openId,
        name: claims.name || req.profile.full_name,
        email: req.profile.email,
      };
      next();
    })
    .catch((error) => {
      if (res.headersSent) return;
      res
        .status(error.status || 401)
        .json({ error: error.message || "Sessão inválida." });
    });
}

async function audit(profile, action) {
  const safeAction = String(action).slice(0, 1000);
  await query(
    "INSERT INTO history (id, actor_id, actor_name, action) VALUES (?, ?, ?, ?)",
    [randomUUID(), profile.id, profile.full_name, safeAction],
  );
  await query(
    `INSERT INTO notifications (id, type, title, content, sender_id, sender_name)
     VALUES (?, 'system_change', 'Alteração na secretaria', ?, ?, ?)`,
    [randomUUID(), safeAction, profile.id, profile.full_name],
  );
}

async function categoryExists(id) {
  const rows = await query("SELECT id FROM categories WHERE id = ?", [id]);
  return rows.length > 0;
}

app.get("/api/health", async (_req, res) => {
  try {
    await query("SELECT 1 AS healthy");
    res.status(200).json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.get("/api/settings", async (_req, res, next) => {
  try {
    const rows = await query(
      "SELECT whatsapp, facebook FROM settings WHERE id = 1 LIMIT 1",
    );
    res.json(rows[0] || { whatsapp: "", facebook: "" });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", (req, res, next) => {
  try {
    startOAuth(req, res, req.body?.origin);
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/callback", async (req, res, next) => {
  try {
    const state = validateOAuthState(req, req.query.state);
    clearOAuthStateCookie(res);
    if (!state || typeof req.query.code !== "string") {
      return res.redirect(302, "/?login=failed");
    }
    const tokens = await exchangeCode(req.query.code, state.redirectUri);
    if (!tokens.accessToken)
      throw new Error("Resposta de autenticação inválida.");
    const identity = await getUserInfo(tokens.accessToken);
    if (!identity.openId)
      throw new Error("Não foi possível identificar esta conta.");
    await ensureProfile(identity);
    setSessionCookie(res, identity);
    res.redirect(302, "/");
  } catch (error) {
    console.error("OAuth callback failed:", error);
    clearOAuthStateCookie(res);
    if (!res.headersSent) return res.redirect(302, "/?login=failed");
    return;
  }
});

app.get("/api/auth/session", (req, res) => {
  const claims = readSessionClaims(req);
  if (!claims) return res.json(null);
  claims.rawToken = (() => {
    const raw = req.headers.cookie || "";
    const found = raw
      .split(";")
      .map((part) => part.trim())
      .find(
        (part) =>
          part.startsWith("webdev_app_session=") ||
          part.startsWith("app_session_id="),
      );
    try {
      return found
        ? decodeURIComponent(found.slice(found.indexOf("=") + 1))
        : "";
    } catch {
      return "";
    }
  })();
  loadProfileFromClaims(claims)
    .then((profile) =>
      res.json({
        user: {
          id: claims.openId,
          name: claims.name || profile.full_name,
          email: profile.email,
        },
        profile,
      }),
    )
    .catch((error) => {
      clearSessionCookie(res);
      res
        .status(error.status || 401)
        .json({ error: error.message || "Sessão inválida." });
    });
});

app.post("/api/auth/logout", (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

app.get("/api/data/:table", requireSession, async (req, res, next) => {
  try {
    const table = req.params.table;
    if (!tableNames.has(table) || table === "settings")
      return res.status(404).json({ error: "Recurso não encontrado." });
    const order = orderColumns.has(req.query.order)
      ? req.query.order
      : table === "documents"
        ? "updated_at"
        : table === "schedules"
          ? "due_date"
          : "created_at";
    const direction =
      table === "documents" && order === "updated_at" ? "DESC" : "DESC";
    let sql;
    switch (table) {
      case "categories":
        sql = `SELECT * FROM categories ORDER BY \`${order === "due_date" || order === "updated_at" ? "created_at" : order}\` ${direction} LIMIT 1000`;
        break;
      case "documents":
        sql =
          req.profile.role === "normal"
            ? `SELECT * FROM documents WHERE is_public = TRUE AND is_archived = FALSE ORDER BY \`${order === "due_date" ? "updated_at" : order}\` ${direction} LIMIT 1000`
            : `SELECT * FROM documents ORDER BY \`${order === "due_date" ? "updated_at" : order}\` ${direction} LIMIT 1000`;
        break;
      case "schedules":
        requirePermission(req.profile, "scheduleDoc");
        sql = `SELECT * FROM schedules ORDER BY \`${order === "updated_at" ? "due_date" : order}\` ${direction} LIMIT 1000`;
        break;
      case "notifications":
        requirePermission(req.profile, "viewNotifs");
        sql = `SELECT * FROM notifications ORDER BY \`${order === "updated_at" || order === "due_date" ? "created_at" : order}\` ${direction} LIMIT 1000`;
        break;
      case "history":
        requirePrincipal(req.profile);
        sql = `SELECT * FROM history ORDER BY \`${order === "updated_at" || order === "due_date" ? "created_at" : order}\` ${direction} LIMIT 1000`;
        break;
      case "profiles":
        requirePrincipal(req.profile);
        sql =
          "SELECT id, full_name, email, role, permissions, created_at, is_active FROM profiles WHERE is_active = TRUE ORDER BY created_at DESC LIMIT 1000";
        break;
      default:
        return res.status(404).json({ error: "Recurso não encontrado." });
    }
    const rows = await query(sql);
    res.json(table === "profiles" ? rows.map(publicProfile) : rows);
  } catch (error) {
    next(error);
  }
});

app.post("/api/data/:table", requireSession, async (req, res, next) => {
  try {
    const { table } = req.params;
    const body = req.body || {};
    if (!tableNames.has(table))
      return res.status(404).json({ error: "Recurso não encontrado." });
    if (table === "categories") {
      requirePermission(req.profile, "addCategory");
      const name = trimmed(body.name, 255, "Nome da categoria");
      const id = randomUUID();
      await query(
        "INSERT INTO categories (id, name, created_by) VALUES (?, ?, ?)",
        [id, name, req.profile.id],
      );
      await audit(req.profile, `Criou categoria ${name}`);
      const rows = await query("SELECT * FROM categories WHERE id = ?", [id]);
      return res.status(201).json(rows[0]);
    }
    if (table === "documents") {
      requirePermission(req.profile, "addDoc");
      const title = trimmed(body.title, 500, "Título");
      const content =
        typeof body.content === "string"
          ? body.content.slice(0, 1_000_000)
          : "";
      if (!content.trim())
        throw Object.assign(new Error("O conteúdo é obrigatório."), {
          status: 400,
        });
      const categoryId = String(body.category_id || "");
      if (!(await categoryExists(categoryId)))
        throw Object.assign(new Error("Selecione uma categoria válida."), {
          status: 400,
        });
      const isPublic = Boolean(body.is_public);
      if (isPublic) requirePermission(req.profile, "publishDoc");
      const id = randomUUID();
      await query(
        `INSERT INTO documents (id, category_id, title, content, is_public, updated_by, updated_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          categoryId,
          title,
          content,
          isPublic,
          req.profile.id,
          req.profile.full_name,
        ],
      );
      await audit(req.profile, `Criou documento ${title}`);
      const rows = await query("SELECT * FROM documents WHERE id = ?", [id]);
      return res.status(201).json(rows[0]);
    }
    if (table === "schedules") {
      requirePermission(req.profile, "scheduleDoc");
      const title = trimmed(body.title, 500, "Título");
      const assignee =
        typeof body.assignee === "string"
          ? body.assignee.trim().slice(0, 255)
          : "";
      const categoryId = String(body.category_id || "");
      const dueDate = String(body.due_date || "");
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
        !(await categoryExists(categoryId))
      ) {
        throw Object.assign(
          new Error("Categoria ou data do agendamento inválida."),
          { status: 400 },
        );
      }
      const id = randomUUID();
      await query(
        "INSERT INTO schedules (id, title, category_id, due_date, assignee, created_by) VALUES (?, ?, ?, ?, ?, ?)",
        [id, title, categoryId, dueDate, assignee, req.profile.id],
      );
      await audit(req.profile, `Agendou documento ${title}`);
      const rows = await query("SELECT * FROM schedules WHERE id = ?", [id]);
      return res.status(201).json(rows[0]);
    }
    if (table === "notifications") {
      if (
        req.profile.role !== "normal" ||
        !["user_doc", "user_request"].includes(body.type)
      ) {
        throw Object.assign(new Error("Ação não autorizada."), { status: 403 });
      }
      const title = trimmed(body.title, 500, "Título");
      const content =
        typeof body.content === "string"
          ? body.content.slice(0, 1_000_000)
          : "";
      const id = randomUUID();
      await query(
        "INSERT INTO notifications (id, type, title, content, sender_id, sender_name) VALUES (?, ?, ?, ?, ?, ?)",
        [id, body.type, title, content, req.profile.id, req.profile.full_name],
      );
      return res.status(201).json({ id });
    }
    return res.status(403).json({ error: "Operação não permitida." });
  } catch (error) {
    next(error);
  }
});

app.put("/api/data/:table/:id", requireSession, async (req, res, next) => {
  try {
    const { table, id } = req.params;
    const body = req.body || {};
    if (!tableNames.has(table) || !validId(id))
      return res.status(404).json({ error: "Recurso não encontrado." });
    if (table === "settings") {
      requirePrincipal(req.profile);
      if (id !== "1")
        return res.status(404).json({ error: "Configuração não encontrada." });
      const whatsapp = String(body.whatsapp || "")
        .replace(/\D/g, "")
        .slice(0, 32);
      const facebook = String(body.facebook || "").trim();
      if (facebook) {
        let url;
        try {
          url = new URL(facebook);
        } catch {
          throw Object.assign(
            new Error("O Facebook deve usar um endereço HTTPS válido."),
            { status: 400 },
          );
        }
        if (url.protocol !== "https:")
          throw Object.assign(
            new Error("O Facebook deve usar um endereço HTTPS válido."),
            { status: 400 },
          );
      }
      await query(
        "UPDATE settings SET whatsapp = ?, facebook = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = 1",
        [whatsapp, facebook],
      );
      return res.json({ id: 1, whatsapp, facebook });
    }
    if (table === "documents") {
      const rows = await query("SELECT * FROM documents WHERE id = ?", [id]);
      const existing = rows[0];
      if (!existing)
        return res.status(404).json({ error: "Documento não encontrado." });
      const changes = [];
      const values = [];
      if (
        ["title", "content", "category_id"].some((field) =>
          Object.hasOwn(body, field),
        )
      ) {
        requirePermission(req.profile, "editDoc");
        if (Object.hasOwn(body, "title")) {
          changes.push("title = ?");
          values.push(trimmed(body.title, 500, "Título"));
        }
        if (Object.hasOwn(body, "content")) {
          if (typeof body.content !== "string" || !body.content.trim())
            throw Object.assign(new Error("O conteúdo é obrigatório."), {
              status: 400,
            });
          changes.push("content = ?");
          values.push(body.content.slice(0, 1_000_000));
        }
        if (Object.hasOwn(body, "category_id")) {
          if (!(await categoryExists(String(body.category_id))))
            throw Object.assign(new Error("Categoria inválida."), {
              status: 400,
            });
          changes.push("category_id = ?");
          values.push(String(body.category_id));
        }
      }
      if (Object.hasOwn(body, "is_public")) {
        requirePermission(req.profile, "publishDoc");
        changes.push("is_public = ?");
        values.push(Boolean(body.is_public));
      }
      if (Object.hasOwn(body, "is_archived")) {
        requirePermission(
          req.profile,
          body.is_archived ? "addArchive" : "removeArchive",
        );
        changes.push("is_archived = ?");
        values.push(Boolean(body.is_archived));
      }
      if (!changes.length)
        return res.status(400).json({ error: "Nenhuma alteração válida." });
      changes.push(
        "updated_by = ?",
        "updated_by_name = ?",
        "updated_at = CURRENT_TIMESTAMP(3)",
      );
      values.push(req.profile.id, req.profile.full_name, id);
      await query(
        `UPDATE documents SET ${changes.join(", ")} WHERE id = ?`,
        values,
      );
      await audit(req.profile, `Atualizou documento ${existing.title}`);
      const updated = await query("SELECT * FROM documents WHERE id = ?", [id]);
      return res.json(updated[0]);
    }
    if (table === "categories") {
      requirePermission(req.profile, "addCategory");
      const name = trimmed(body.name, 255, "Nome da categoria");
      await query("UPDATE categories SET name = ? WHERE id = ?", [name, id]);
      await audit(req.profile, `Renomeou categoria ${name}`);
      return res.json({ id, name });
    }
    if (table === "schedules") {
      requirePermission(req.profile, "scheduleDoc");
      if (!["Pendente", "Concluído"].includes(body.status))
        throw Object.assign(new Error("Estado de agendamento inválido."), {
          status: 400,
        });
      await query("UPDATE schedules SET status = ? WHERE id = ?", [
        body.status,
        id,
      ]);
      await audit(
        req.profile,
        `Alterou estado do agendamento ${id} para ${body.status}`,
      );
      const updated = await query("SELECT * FROM schedules WHERE id = ?", [id]);
      return res.json(updated[0] || null);
    }
    if (table === "notifications") {
      requirePermission(req.profile, "viewNotifs");
      if (typeof body.is_read !== "boolean")
        throw Object.assign(new Error("Atualização inválida."), {
          status: 400,
        });
      await query("UPDATE notifications SET is_read = ? WHERE id = ?", [
        body.is_read,
        id,
      ]);
      return res.json({ id, is_read: body.is_read });
    }
    return res.status(403).json({ error: "Operação não permitida." });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/data/:table/:id", requireSession, async (req, res, next) => {
  try {
    const { table, id } = req.params;
    if (!tableNames.has(table) || !validId(id))
      return res.status(404).json({ error: "Recurso não encontrado." });
    if (table === "documents") {
      requirePermission(req.profile, "deleteDoc");
      const rows = await query("SELECT title FROM documents WHERE id = ?", [
        id,
      ]);
      if (!rows.length)
        return res.status(404).json({ error: "Documento não encontrado." });
      await query("DELETE FROM documents WHERE id = ?", [id]);
      await audit(req.profile, `Eliminou documento ${rows[0].title}`);
      return res.status(204).end();
    }
    if (table === "categories") {
      requirePermission(req.profile, "addCategory");
      const rows = await query("SELECT name FROM categories WHERE id = ?", [
        id,
      ]);
      if (!rows.length)
        return res.status(404).json({ error: "Categoria não encontrada." });
      await query("DELETE FROM categories WHERE id = ?", [id]);
      await audit(req.profile, `Eliminou categoria ${rows[0].name}`);
      return res.status(204).end();
    }
    if (table === "schedules") {
      requirePermission(req.profile, "scheduleDoc");
      await query("DELETE FROM schedules WHERE id = ?", [id]);
      await audit(req.profile, `Eliminou agendamento ${id}`);
      return res.status(204).end();
    }
    return res.status(403).json({ error: "Operação não permitida." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/users", requireSession, async (req, res, next) => {
  try {
    requirePrincipal(req.profile);
    const { action, user_id: userId } = req.body || {};
    if (!validId(String(userId || "")) || userId === req.profile.id)
      throw Object.assign(new Error("Conta inválida ou protegida."), {
        status: 400,
      });
    const rows = await query("SELECT * FROM profiles WHERE id = ? LIMIT 1", [
      userId,
    ]);
    const target = rows[0];
    if (!target || target.role === "principal")
      throw Object.assign(
        new Error("Conta principal protegida ou usuário não encontrado."),
        { status: 403 },
      );
    if (action === "remove") {
      await query("UPDATE profiles SET is_active = FALSE WHERE id = ?", [
        userId,
      ]);
      await audit(req.profile, `Desativou a conta ${target.full_name}`);
      return res.json({ ok: true });
    }
    if (action === "permissions" || action === "update") {
      const submitted =
        req.body.permissions && typeof req.body.permissions === "object"
          ? req.body.permissions
          : {};
      const permissions = Object.fromEntries(
        Object.entries(submitted).filter(
          ([key, value]) => permissionKeys.has(key) && value === true,
        ),
      );
      const role =
        req.body.role === "admin"
          ? "admin"
          : req.body.role === "normal"
            ? "normal"
            : target.role;
      await query(
        "UPDATE profiles SET role = ?, permissions = ? WHERE id = ?",
        [role, JSON.stringify(permissions), userId],
      );
      await audit(
        req.profile,
        `Atualizou papel/permissões de ${target.full_name}`,
      );
      return res.json({ ok: true });
    }
    if (action === "invite") {
      return res.status(409).json({
        error:
          "A pessoa deve autenticar-se no portal uma primeira vez antes de poder receber um papel.",
      });
    }
    return res.status(400).json({ error: "Ação desconhecida." });
  } catch (error) {
    next(error);
  }
});

app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Rota não encontrada." }),
);

if (!isDevApi) {
  if (existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: "1h" }));
    app.get(/.*/, (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }
}

app.use((error, _req, res, _next) => {
  console.error(error);
  if (res.headersSent) return;
  res.status(error.status || 500).json({
    error: error.status ? error.message : "Erro interno do servidor.",
  });
});

async function start() {
  await runMigrations();
  const port = Number(
    process.env.NINHO_DEV_API_PORT ||
      process.env.PORT ||
      (isDevApi ? 3001 : 3000),
  );
  app.listen(port, "0.0.0.0", () =>
    console.log(`Servidor ativo na porta ${port}.`),
  );
}

start().catch(async (error) => {
  console.error("Falha ao iniciar aplicação:", error);
  await pool.end().catch(() => {});
  process.exit(1);
});
