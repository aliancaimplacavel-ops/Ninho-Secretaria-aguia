import "./styles.css";
import { isConfigured, requireSupabase } from "./lib/supabase.js";
import { signIn, getCurrentProfile, signOut, can } from "./auth.js";
import { list, save, remove, markRead, callAdminFunction } from "./data.js";

const app = document.querySelector("#app");
const esc = (value = "") =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let session = null,
  tab = "documents",
  query = "",
  settings = { whatsapp: "", facebook: "" },
  cache = {};
const menu = [
  ["documents", "Documentos"],
  ["archive", "Arquivo Morto"],
  ["schedules", "Agendamentos"],
  ["notifications", "Notificações"],
  ["history", "Histórico"],
  ["users", "Contas e permissões"],
  ["settings", "Configurações"],
];
const permKeys = [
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
const labelDate = (value) =>
  value ? new Date(value).toLocaleString("pt-BR") : "—";
const safeHttpsUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
};
const toast = (message) => {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 3200);
};
const fail = (error) => {
  console.error(error);
  toast(error?.message || "Não foi possível concluir a operação.");
};
const db = () => requireSupabase();

async function loadSettings() {
  if (!isConfigured) return;
  try {
    const { data, error } = await db()
      .from("settings")
      .select("whatsapp,facebook")
      .eq("id", 1)
      .maybeSingle();
    if (!error && data) settings = data;
  } catch (e) {
    console.warn(e);
  }
}
function renderLanding(error = "") {
  const facebookUrl = safeHttpsUrl(settings.facebook);
  app.innerHTML = `<main class="landing"><section class="landing-content"><div class="crest"><img src="/images/clube-aguia-logo.jpg" alt="Logomarca do Clube de Desbravadores Águia"></div><div class="eyebrow">Clube de Desbravadores • Luanda</div><h1>Ninho: <span style="color:#56dfaa">Secretaria Águia</span></h1><p>Missão Sul de Luanda e Cabinda · Região de Samba e Maianga · Igreja Morro Bento</p><div class="actions"><button class="btn primary" data-action="show-login">Entrar na secretaria</button>${settings.whatsapp ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(settings.whatsapp.replace(/\D/g, ""))}?text=${encodeURIComponent("Olá Secretaria do Clube de Desbravadores Águia! Gostaria de fazer uma solicitação.")}">Solicitar pelo WhatsApp</a>` : ""}</div>${facebookUrl ? `<p><a class="btn ghost small" target="_blank" rel="noopener noreferrer" href="${esc(facebookUrl)}">Facebook do Clube</a></p>` : ""}${!settings.whatsapp ? '<p class="muted">O contato da secretaria será exibido depois de configurado pelo Administrador Principal.</p>' : ""}${!isConfigured ? '<div class="panel login-card"><p>Para ativar o portal, configure primeiro o Supabase conforme o README.</p></div>' : ""}<div id="login-slot"></div>${error ? `<p class="error">${esc(error)}</p>` : ""}</section></main>`;
}
function showLogin() {
  const slot = document.querySelector("#login-slot");
  if (!slot) return;
  slot.innerHTML = `<section class="panel login-card"><h2>Acesso à secretaria</h2><form id="login-form" class="form"><div class="field"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required></div><div class="field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="current-password" required></div><button class="btn primary" type="submit">Entrar</button></form><p id="login-error" class="error hidden"></p></section>`;
  document
    .querySelector("#login-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      try {
        session = await signIn(
          String(f.get("email")),
          String(f.get("password")),
        );
        await openDashboard();
      } catch (err) {
        const box = document.querySelector("#login-error");
        box.textContent = err.message;
        box.classList.remove("hidden");
      }
    });
}
async function loadData() {
  const [categories, documents] = await Promise.all([
    list("categories", "created_at"),
    list("documents", "updated_at"),
  ]);
  cache = {
    categories,
    documents,
    schedules: [],
    notifications: [],
    history: [],
    profiles: [],
  };
  if (session.profile.role !== "normal") {
    const jobs = [];
    if (can(session.profile, "scheduleDoc"))
      jobs.push(
        list("schedules", "due_date").then((x) => (cache.schedules = x)),
      );
    if (can(session.profile, "viewNotifs"))
      jobs.push(
        list("notifications", "created_at").then(
          (x) => (cache.notifications = x),
        ),
      );
    if (session.profile.role === "principal")
      jobs.push(
        list("history", "created_at").then((x) => (cache.history = x)),
        list("profiles", "created_at").then((x) => (cache.profiles = x)),
      );
    await Promise.all(jobs);
  }
}
function navAllowed(id) {
  if (["users", "history", "settings"].includes(id))
    return session.profile.role === "principal";
  if (id === "archive")
    return (
      can(session.profile, "addArchive") ||
      can(session.profile, "removeArchive")
    );
  if (id === "schedules") return can(session.profile, "scheduleDoc");
  if (id === "notifications") return can(session.profile, "viewNotifs");
  return true;
}
function shell() {
  const p = session.profile;
  app.innerHTML = `<div class="app-shell"><aside class="sidebar" id="sidebar"><div class="brand"><img src="/images/clube-aguia-logo.jpg" alt=""><span>Ninho: Águia<small>Secretaria · Igreja Morro Bento</small></span></div><div class="user-box"><strong>${esc(p.full_name)}</strong><br><span class="badge">${p.role === "principal" ? "Administrador Principal" : p.role === "admin" ? "Administrador" : "Usuário"}</span></div><nav class="nav">${menu
    .filter(([id]) => navAllowed(id))
    .map(
      ([id, name]) =>
        `<button class="${id === tab ? "active" : ""}" data-tab="${id}">${name}</button>`,
    )
    .join(
      "",
    )}</nav><div class="sidebar-footer"><button class="btn danger" data-action="logout">Sair da secretaria</button></div></aside><main class="main"><header class="topbar"><button class="btn mobile-menu" data-action="menu">☰</button><input aria-label="Pesquisar documentos" id="search" placeholder="Pesquisar título, conteúdo ou categoria…" value="${esc(query)}"><span class="muted">${esc(p.full_name)}</span></header><section class="content" id="content"></section></main></div><dialog id="modal"></dialog>`;
  document.querySelector("#search").addEventListener("input", (e) => {
    query = e.target.value;
    renderTab();
  });
}
const categoryName = (id) =>
  cache.categories.find((c) => c.id === id)?.name || "Sem categoria";
function pageHead(title, sub = "", actions = "") {
  return `<div class="page-head"><div><h2>${esc(title)}</h2><div class="muted">${esc(sub)}</div></div><div class="row">${actions}</div></div>`;
}
function docCard(d) {
  const perms =
    session.profile.role === "normal"
      ? ["downloadDoc"]
      : [
          "editDoc",
          "publishDoc",
          "addArchive",
          "deleteDoc",
          "downloadDoc",
          "printDoc",
        ];
  return `<article class="panel doc-card"><span class="badge">${esc(categoryName(d.category_id))}</span> ${d.is_archived ? '<span class="badge amber">Arquivo Morto</span>' : ""}<h4>${esc(d.title)}</h4><p>${esc(d.content)}</p><div class="meta">Modificado: ${labelDate(d.updated_at)} · ${esc(d.updated_by_name || "")}</div><div class="row" style="margin-top:12px"><button class="btn small" data-action="read" data-id="${esc(d.id)}">Ler</button>${session.profile.role !== "normal" && can(session.profile, "editDoc") ? `<button class="btn small" data-action="edit-doc" data-id="${esc(d.id)}">Editar</button>` : ""}${session.profile.role !== "normal" && can(session.profile, "publishDoc") ? `<button class="btn small" data-action="publish" data-id="${esc(d.id)}">${d.is_public ? "Restringir" : "Disponibilizar"}</button>` : ""}${session.profile.role !== "normal" && !d.is_archived && can(session.profile, "addArchive") ? `<button class="btn small" data-action="archive" data-id="${esc(d.id)}">Arquivar</button>` : ""}${session.profile.role !== "normal" && d.is_archived && can(session.profile, "removeArchive") ? `<button class="btn small" data-action="restore" data-id="${esc(d.id)}">Restaurar</button>` : ""}${session.profile.role === "normal" || can(session.profile, "downloadDoc") ? `<button class="btn small" data-action="download" data-id="${esc(d.id)}">Baixar</button>` : ""}${can(session.profile, "printDoc") ? `<button class="btn small" data-action="print" data-id="${esc(d.id)}">Imprimir</button>` : ""}${session.profile.role !== "normal" && can(session.profile, "deleteDoc") ? `<button class="btn small danger" data-action="delete-doc" data-id="${esc(d.id)}">Eliminar</button>` : ""}</div></article>`;
}
function renderTab() {
  const root = document.querySelector("#content");
  if (!root) return;
  const docs = cache.documents || [];
  const q = query.trim().toLocaleLowerCase("pt-BR");
  if (tab === "documents" || tab === "archive") {
    const archived = tab === "archive";
    let items = docs.filter((d) => Boolean(d.is_archived) === archived);
    if (session.profile.role === "normal")
      items = items.filter((d) => d.is_public && !d.is_archived);
    if (q)
      items = items.filter((d) =>
        (d.title + " " + d.content + " " + categoryName(d.category_id))
          .toLocaleLowerCase("pt-BR")
          .includes(q),
      );
    root.innerHTML =
      pageHead(
        archived ? "Arquivo Morto" : "Acervo de Documentos",
        archived
          ? "Documentos arquivados podem ser restaurados por um administrador autorizado."
          : "Documentos ativos agrupados por categoria; cada alteração mantém data e hora.",
        `${can(session.profile, "addCategory") && !archived ? '<button class="btn" data-action="add-category">+ Categoria</button>' : ""}${can(session.profile, "useTemplate") && can(session.profile, "addDoc") && !archived ? '<button class="btn" data-action="template">Usar modelo</button>' : ""}${can(session.profile, "addDoc") && !archived ? '<button class="btn primary" data-action="add-doc">+ Documento</button>' : ""}${session.profile.role === "normal" ? '<button class="btn" data-action="submit-doc">Enviar documento</button><button class="btn warn" data-action="request-doc">Solicitar documento</button>' : ""}`,
      ) +
      `<div class="row"><label class="muted">Ordenar <select id="sort"><option value="newest">Mais recente</option><option value="oldest">Menos recente</option><option value="az">A–Z</option><option value="za">Z–A</option></select></label></div><div id="doc-list"></div>`;
    const sort = document.querySelector("#sort");
    sort.addEventListener("change", () =>
      renderDocList(items, sort.value, archived),
    );
    renderDocList(items, "newest", archived);
    return;
  }
  if (tab === "schedules") {
    root.innerHTML =
      pageHead(
        "Agendamentos",
        "Prazos de relatórios, atas e fichas.",
        can(session.profile, "scheduleDoc")
          ? '<button class="btn primary" data-action="add-schedule">Agendar documento</button>'
          : "",
      ) +
      `<div class="grid">${(cache.schedules || []).map((s) => `<article class="panel"><span class="badge ${s.status === "Concluído" ? "" : "amber"}">${esc(s.status)}</span><h3>${esc(s.title)}</h3><p>${esc(categoryName(s.category_id))} · Responsável: ${esc(s.assignee)}</p><p>Prazo: ${esc(s.due_date)}</p>${s.status !== "Concluído" ? '<button class="btn small" data-action="complete-schedule" data-id="' + esc(s.id) + '">Marcar concluído</button>' : ""}</article>`).join("") || '<p class="empty">Nenhum agendamento.</p>'}</div>`;
    return;
  }
  if (tab === "notifications") {
    root.innerHTML =
      pageHead(
        "Notificações",
        "Envios de documentos, pedidos e alterações administrativas.",
      ) +
      `<div class="list">${(cache.notifications || []).map((n) => `<article class="panel"><span class="badge ${n.type === "user_request" ? "amber" : ""}">${esc(n.type)}</span><h3>${esc(n.title)}</h3><p>${esc(n.content)}</p><div class="meta">${labelDate(n.created_at)} · ${n.is_read ? "Lida" : "Não lida"}</div>${!n.is_read ? `<button class="btn small" data-action="read-notif" data-id="${esc(n.id)}">Marcar lida</button>` : ""}</article>`).join("") || '<p class="empty">Nenhuma notificação.</p>'}</div>`;
    return;
  }
  if (tab === "history") {
    root.innerHTML =
      pageHead(
        "Histórico da Secretaria",
        "Auditoria das ações registadas no banco de dados.",
      ) +
      `<div class="list">${(cache.history || []).map((h) => `<article class="panel"><strong>${esc(h.action)}</strong><div class="meta">${labelDate(h.created_at)} · ${esc(h.actor_name || "Sistema")}</div></article>`).join("") || '<p class="empty">Nenhum registro de histórico.</p>'}</div>`;
    return;
  }
  if (tab === "users") {
    root.innerHTML =
      pageHead(
        "Contas e permissões",
        "Apenas o Administrador Principal gere contas e papéis.",
        '<button class="btn primary" data-action="add-user">Convidar usuário</button>',
      ) +
      `<div class="grid">${(cache.profiles || []).map((u) => `<article class="panel"><span class="badge">${esc(u.role)}</span><h3>${esc(u.full_name)}</h3><div class="meta">${esc(u.email || "E-mail via Auth")}</div>${u.role !== "principal" ? `<div class="row"><button class="btn small" data-action="permissions" data-id="${esc(u.id)}">Editar permissões</button><button class="btn small danger" data-action="remove-user" data-id="${esc(u.id)}">Remover</button></div>` : '<p class="muted">Conta protegida: não pode ser removida.</p>'}</article>`).join("") || '<p class="empty">Sem contas carregadas.</p>'}</div>`;
    return;
  }
  if (tab === "settings") {
    root.innerHTML =
      pageHead("Configurações", "Contatos públicos da secretaria.") +
      `<form id="settings-form" class="panel form"><div class="field"><label>Número de WhatsApp com DDI (apenas números)</label><input name="whatsapp" value="${esc(settings.whatsapp)}" placeholder="2449…"></div><div class="field"><label>Link do Facebook</label><input name="facebook" type="url" value="${esc(settings.facebook)}" placeholder="https://facebook.com/…"></div><button class="btn primary">Salvar contatos</button></form>`;
    document
      .querySelector("#settings-form")
      .addEventListener("submit", saveSettings);
  }
}
function renderDocList(items, sort = "newest", archived = false) {
  const target = document.querySelector("#doc-list");
  if (!target) return;
  const sorted = [...items].sort((a, b) =>
    sort === "az"
      ? a.title.localeCompare(b.title, "pt-BR")
      : sort === "za"
        ? b.title.localeCompare(a.title, "pt-BR")
        : sort === "oldest"
          ? new Date(a.updated_at) - new Date(b.updated_at)
          : new Date(b.updated_at) - new Date(a.updated_at),
  );
  const cats = [...(cache.categories || [])].sort((a, b) =>
    sort === "az"
      ? a.name.localeCompare(b.name, "pt-BR")
      : sort === "za"
        ? b.name.localeCompare(a.name, "pt-BR")
        : sort === "oldest"
          ? new Date(a.created_at) - new Date(b.created_at)
          : new Date(b.created_at) - new Date(a.created_at),
  );
  target.innerHTML =
    cats
      .map((c) => {
        const group = sorted.filter((d) => d.category_id === c.id);
        return group.length
          ? `<section class="category"><h3>${esc(c.name)} <span class="meta">(${group.length})</span></h3><div class="grid">${group.map(docCard).join("")}</div></section>`
          : "";
      })
      .join("") || '<p class="empty">Nenhum documento encontrado.</p>';
}
function modalForm(title, body, submit) {
  const d = document.querySelector("#modal");
  d.innerHTML = `<div class="dialog-head"><h3>${esc(title)}</h3><button class="btn small" type="button" data-action="close-modal">Fechar</button></div>${body}`;
  d.showModal();
  d.querySelector("form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await submit(new FormData(e.currentTarget));
      d.close();
      await refresh();
      toast("Operação concluída.");
    } catch (err) {
      fail(err);
    }
  });
}
function documentForm(doc = null, template = null) {
  const categories = cache.categories;
  if (!categories.length) {
    toast("Crie uma categoria antes de adicionar documentos.");
    return;
  }
  modalForm(
    doc ? "Editar documento" : "Novo documento",
    `<form class="form"><div class="field"><label>Título</label><input name="title" required value="${esc(doc?.title || template?.title || "")}"></div><div class="field"><label>Categoria (obrigatória)</label><select name="category_id" required>${categories.map((c) => `<option value="${esc(c.id)}" ${doc?.category_id === c.id || (!doc && !template && categories[0]?.id === c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div><div class="field"><label>Conteúdo</label><textarea name="content" required>${esc(doc?.content || template?.content || "")}</textarea></div>${can(session.profile, "publishDoc") ? `<label><input name="is_public" type="checkbox" ${doc?.is_public ? "checked" : ""}> Disponibilizar a usuários normais</label>` : ""}<button class="btn primary">Salvar</button></form>`,
    async (f) => {
      const payload = {
        title: String(f.get("title")).trim(),
        category_id: String(f.get("category_id")),
        content: String(f.get("content")).trim(),
        updated_by: session.profile.id,
        updated_by_name: session.profile.full_name,
        updated_at: new Date().toISOString(),
      };
      if (can(session.profile, "publishDoc"))
        payload.is_public = f.get("is_public") === "on";
      await save("documents", payload, doc?.id);
    },
  );
}
async function refresh() {
  await loadData();
  shell();
  renderTab();
}
async function openDashboard() {
  await refresh();
}
async function saveSettings(e) {
  if (e instanceof Event) e.preventDefault();
  const f = new FormData(e.target);
  const facebook = String(f.get("facebook")).trim();
  if (facebook && !safeHttpsUrl(facebook))
    throw new Error("O Facebook deve usar um endereço HTTPS válido.");
  const { error } = await db()
    .from("settings")
    .upsert({
      id: 1,
      whatsapp: String(f.get("whatsapp")).replace(/\D/g, ""),
      facebook,
      updated_at: new Date().toISOString(),
    });
  if (error) throw error;
  await loadSettings();
  toast("Contatos atualizados.");
}
async function sendUserAction(type) {
  const title = prompt(
    type === "user_doc"
      ? "Título do documento enviado"
      : "Qual documento você solicita?",
  );
  if (!title) return;
  const content = prompt("Escreva uma descrição ou o conteúdo:") || "";
  const { error } = await db().from("notifications").insert({
    type,
    title,
    content,
    sender_id: session.profile.id,
    sender_name: session.profile.full_name,
  });
  if (error) throw error;
  toast("Enviado à secretaria.");
}
async function act(action, id) {
  const doc = cache.documents.find((d) => d.id === id),
    schedule = (cache.schedules || []).find((s) => s.id === id),
    profile = (cache.profiles || []).find((p) => p.id === id);
  switch (action) {
    case "show-login":
      showLogin();
      break;
    case "menu":
      document.querySelector("#sidebar").classList.toggle("open");
      break;
    case "close-modal":
      document.querySelector("#modal").close();
      break;
    case "logout":
      await signOut();
      session = null;
      tab = "documents";
      renderLanding();
      break;
    case "add-category": {
      const name = prompt("Nome da categoria:");
      if (name?.trim()) {
        const { error } = await db()
          .from("categories")
          .insert({ name: name.trim(), created_by: session.profile.id });
        if (error) throw error;
        await refresh();
      }
      break;
    }
    case "add-doc":
      documentForm();
      break;
    case "edit-doc":
      if (doc) documentForm(doc);
      break;
    case "template": {
      if (!can(session.profile, "addDoc")) {
        toast("A sua conta não pode criar documentos.");
        break;
      }
      const templates = [
        [
          "Ata de Reunião Regular — Clube Águia",
          "CLUBE DE DESBRAVADORES ÁGUIA\nATA DE REUNIÃO REGULAR\n\nData: ____/____/______\nLocal: Igreja Morro Bento\n\n1. ABERTURA\n2. MEDITAÇÃO\n3. ATIVIDADES\n4. ENCERRAMENTO\n\nAssinatura da Secretaria: __________________",
        ],
        [
          "Autorização de Saída e Acampamento",
          "CLUBE DE DESBRAVADORES ÁGUIA\nTERMO DE AUTORIZAÇÃO DE SAÍDA / ACAMPAMENTO\n\nResponsável legal: __________________\nDesbravador(a): __________________\nLocal do evento: __________________\nPeríodo: ____/____/______ a ____/____/______\nContato de emergência: __________________\nAssinatura: __________________",
        ],
        [
          "Relatório Mensal de Unidade",
          "CLUBE DE DESBRAVADORES ÁGUIA\nRELATÓRIO MENSAL DE UNIDADE\n\nUnidade: __________________\nConselheiro(a): __________________\nCapitão(ã): __________________\nFrequência média: ____%\nDestaques e necessidades: __________________",
        ],
        [
          "Ficha de Inscrição de Desbravador",
          "CLUBE DE DESBRAVADORES ÁGUIA\nFICHA DE INSCRIÇÃO\n\nNome: __________________\nData de nascimento: ____/____/______\nUnidade: __________________\nResponsável: __________________\nContato: __________________\nTipo sanguíneo / alergias: __________________",
        ],
      ];
      const pick = prompt(
        templates.map((t, i) => `${i + 1}. ${t[0]}`).join("\n") +
          "\nEscolha 1–4:",
      );
      const item = templates[Number(pick) - 1];
      if (item) documentForm(null, { title: item[0], content: item[1] });
      break;
    }
    case "read":
      if (doc)
        modalForm(
          doc.title,
          `<div class="panel"><p>${esc(doc.content).replace(/\n/g, "<br>")}</p><div class="meta">${esc(categoryName(doc.category_id))} · ${labelDate(doc.updated_at)}</div></div>`,
          "",
        );
      break;
    case "publish":
      if (doc) {
        const { error } = await db()
          .from("documents")
          .update({
            is_public: !doc.is_public,
            updated_at: new Date().toISOString(),
            updated_by: session.profile.id,
          })
          .eq("id", id);
        if (error) throw error;
        await refresh();
      }
      break;
    case "archive":
    case "restore":
      if (doc) {
        const { error } = await db()
          .from("documents")
          .update({
            is_archived: action === "archive",
            updated_at: new Date().toISOString(),
            updated_by: session.profile.id,
          })
          .eq("id", id);
        if (error) throw error;
        await refresh();
      }
      break;
    case "delete-doc":
      if (confirm("Eliminar este documento permanentemente?")) {
        await remove("documents", id);
        await refresh();
      }
      break;
    case "download":
      if (doc) {
        const blob = new Blob(
          [
            `${doc.title}\nCategoria: ${categoryName(doc.category_id)}\nModificado: ${labelDate(doc.updated_at)}\n\n${doc.content}`,
          ],
          { type: "text/plain;charset=utf-8" },
        );
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${doc.title.replace(/[^\p{L}\p{N}-]+/gu, "_")}.txt`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      break;
    case "print":
      if (doc) {
        const w = window.open("", "_blank");
        if (w) {
          w.opener = null;
          w.document.write(
            `<title>${esc(doc.title)}</title><h1>${esc(doc.title)}</h1><p>${esc(categoryName(doc.category_id))} · ${labelDate(doc.updated_at)}</p><pre style="white-space:pre-wrap;font:14px sans-serif">${esc(doc.content)}</pre>`,
          );
          w.document.close();
          w.print();
        }
      }
      break;
    case "submit-doc":
      await sendUserAction("user_doc");
      break;
    case "request-doc":
      await sendUserAction("user_request");
      break;
    case "add-schedule": {
      if (!cache.categories.length) {
        toast("Crie uma categoria primeiro.");
        break;
      }
      modalForm(
        "Agendar documento",
        `<form class="form"><div class="field"><label>Documento</label><input name="title" required></div><div class="field"><label>Categoria</label><select name="category_id">${cache.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div><div class="field"><label>Prazo</label><input type="date" name="due_date" required></div><div class="field"><label>Responsável</label><input name="assignee" required></div><button class="btn primary">Agendar</button></form>`,
        async (f) => {
          await save("schedules", {
            title: String(f.get("title")).trim(),
            category_id: String(f.get("category_id")),
            due_date: String(f.get("due_date")),
            assignee: String(f.get("assignee")).trim(),
            status: "Pendente",
            created_by: session.profile.id,
          });
        },
      );
      break;
    }
    case "complete-schedule":
      if (schedule) {
        const { error } = await db()
          .from("schedules")
          .update({ status: "Concluído" })
          .eq("id", id);
        if (error) throw error;
        await refresh();
      }
      break;
    case "read-notif":
      await markRead(id);
      await refresh();
      break;
    case "add-user": {
      const email = prompt("E-mail do novo usuário:");
      if (!email) return;
      const full_name = prompt("Nome completo:") || email;
      const role = prompt("Papel: admin ou normal", "normal");
      if (!["admin", "normal"].includes(role))
        throw new Error("Papel inválido.");
      await callAdminFunction({
        action: "invite",
        email,
        full_name,
        role,
        permissions: {},
      });
      await refresh();
      toast("Convite enviado.");
      break;
    }
    case "remove-user":
      if (
        profile &&
        profile.role !== "principal" &&
        confirm(`Remover ${profile.full_name}?`)
      ) {
        await callAdminFunction({ action: "remove", user_id: id });
        await refresh();
      }
      break;
    case "permissions":
      if (profile && profile.role !== "principal") {
        const value = prompt(
          `Permissões para ${profile.full_name}. Digite as chaves separadas por vírgula:\n${permKeys.join(", ")}`,
          Object.keys(profile.permissions || {})
            .filter((k) => profile.permissions[k])
            .join(", "),
        );
        if (value === null) break;
        const permissions = Object.fromEntries(
          value
            .split(",")
            .map((x) => x.trim())
            .filter((x) => permKeys.includes(x))
            .map((x) => [x, true]),
        );
        await callAdminFunction({
          action: "permissions",
          user_id: id,
          permissions,
        });
        await refresh();
      }
      break;
  }
}
app.addEventListener("click", async (e) => {
  const tabButton = e.target.closest("[data-tab]");
  if (tabButton) {
    tab = tabButton.dataset.tab;
    document.querySelector("#sidebar").classList.remove("open");
    shell();
    renderTab();
    return;
  }
  const button = e.target.closest("[data-action]");
  if (!button) return;
  try {
    await act(button.dataset.action, button.dataset.id);
  } catch (err) {
    fail(err);
  }
});
app.addEventListener("click", () => {});

async function boot() {
  await loadSettings();
  if (!isConfigured) {
    renderLanding();
    return;
  }
  try {
    session = await getCurrentProfile();
    if (session) await openDashboard();
    else renderLanding();
  } catch (error) {
    console.error(error);
    renderLanding("Não foi possível validar a sessão. Tente entrar novamente.");
  }
  db().auth.onAuthStateChange((_event, newSession) => {
    if (!newSession && session) {
      session = null;
      renderLanding();
    }
  });
}
boot();
