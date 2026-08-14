// SilvoTech Lead Finder — клиентская логика.
// Браузер управляет конвейером и дёргает короткие серверные функции,
// чтобы ни один запрос не упирался в таймаут Vercel.

const $ = (id) => document.getElementById(id);
const LS_KEY = "silvotech.leadfinder.v1";

/* ---------- Константы (зеркало api/_lib/core.js, сверяется тестом) ---------- */

export const CSV_COLUMNS = [
  "name", "nip", "city", "address", "industry", "website",
  "contact_person", "email", "phone", "source", "notes"
];

export const PKD_PRESETS = [
  { code: "4674Z", dotted: "46.74.Z", label: "Hurt wyrobów metalowych + hydraulika", core: true },
  { code: "4669Z", dotted: "46.69.Z", label: "Hurt maszyn i urządzeń", core: true },
  { code: "4676Z", dotted: "46.76.Z", label: "Hurt półproduktów (guma, silikon)", core: true },
  { code: "4752Z", dotted: "47.52.Z", label: "Sklepy techniczne", core: true },
  { code: "4791Z", dotted: "47.91.Z", label: "Sprzedaż przez internet", core: true },
  { code: "4690Z", dotted: "46.90.Z", label: "Hurt niewyspecjalizowany", core: false },
  { code: "3312Z", dotted: "33.12.Z", label: "Naprawa maszyn (serwisy)", core: false },
  { code: "4673Z", dotted: "46.73.Z", label: "Hurt materiałów budowlanych", core: false },
  { code: "4661Z", dotted: "46.61.Z", label: "Hurt maszyn rolniczych", core: false },
  { code: "4663Z", dotted: "46.63.Z", label: "Hurt maszyn budowlanych", core: false },
  { code: "4638Z", dotted: "46.38.Z", label: "Hurt żywności (gastro)", core: false },
  { code: "4644Z", dotted: "46.44.Z", label: "Hurt ceramiki i środków czyszczących", core: false },
  { code: "4675Z", dotted: "46.75.Z", label: "Hurt wyrobów chemicznych", core: false },
  { code: "4649Z", dotted: "46.49.Z", label: "Hurt artykułów użytku domowego", core: false }
];

export const QUERY_PRESETS = [
  "hurtownia węży przemysłowych",
  "węże i złącza przemysłowe",
  "hurtownia techniczna",
  "sklep techniczny węże",
  "hydraulika siłowa sklep",
  "pneumatyka hurtownia",
  "artykuły techniczne hurtownia",
  "uszczelnienia techniczne hurtownia",
  "wyposażenie gastronomii hurtownia",
  "części zamienne do maszyn spożywczych"
];

// Страницы-списки для источника «Каталоги». Можно вставлять любые свои.
export const LISTING_PRESETS = [
  "https://www.plastech.pl/katalog-firm/kategoria/Weze-przemyslowe-102",
  "https://www.plastech.pl/katalog-firm/kategoria/Weze-i-przewody-103"
];

export const VOIVODESHIPS = [
  { slug: "MAZOWIECKIE", label: "mazowieckie", city: "Warszawa" },
  { slug: "SLASKIE", label: "śląskie", city: "Katowice" },
  { slug: "WIELKOPOLSKIE", label: "wielkopolskie", city: "Poznań" },
  { slug: "MALOPOLSKIE", label: "małopolskie", city: "Kraków" },
  { slug: "DOLNOSLASKIE", label: "dolnośląskie", city: "Wrocław" },
  { slug: "POMORSKIE", label: "pomorskie", city: "Gdańsk" },
  { slug: "LODZKIE", label: "łódzkie", city: "Łódź" },
  { slug: "KUJAWSKO-POMORSKIE", label: "kujawsko-pomorskie", city: "Bydgoszcz" },
  { slug: "LUBELSKIE", label: "lubelskie", city: "Lublin" },
  { slug: "PODKARPACKIE", label: "podkarpackie", city: "Rzeszów" },
  { slug: "ZACHODNIOPOMORSKIE", label: "zachodniopomorskie", city: "Szczecin" },
  { slug: "WARMINSKO-MAZURSKIE", label: "warmińsko-mazurskie", city: "Olsztyn" },
  { slug: "LUBUSKIE", label: "lubuskie", city: "Zielona Góra" },
  { slug: "OPOLSKIE", label: "opolskie", city: "Opole" },
  { slug: "PODLASKIE", label: "podlaskie", city: "Białystok" },
  { slug: "SWIETOKRZYSKIE", label: "świętokrzyskie", city: "Kielce" }
];

export const AI_PROVIDERS = {
  groq:       { label: "Groq — бесплатно", model: "llama-3.3-70b-versatile", keyUrl: "console.groq.com/keys" },
  gemini:     { label: "Google Gemini — бесплатный лимит", model: "gemini-2.0-flash", keyUrl: "aistudio.google.com/apikey" },
  openrouter: { label: "OpenRouter — есть бесплатные модели", model: "meta-llama/llama-3.3-70b-instruct:free", keyUrl: "openrouter.ai/keys" },
  openai:     { label: "OpenAI", model: "gpt-4o-mini", keyUrl: "platform.openai.com/api-keys" },
  deepseek:   { label: "DeepSeek", model: "deepseek-chat", keyUrl: "platform.deepseek.com/api_keys" },
  custom:     { label: "Свой OpenAI-совместимый сервер", model: "", keyUrl: "" }
};

const TIER_META = {
  A2: { label: "A2 — лучший таргет", cls: "good" },
  A1: { label: "A1 — второй источник", cls: "info" },
  B:  { label: "B — квалифицировать", cls: "warn" },
  C:  { label: "C — смежный канал", cls: "" },
  D:  { label: "D — не реселлер", cls: "" },
  X:  { label: "X — исключено", cls: "bad" }
};
const TIER_ORDER = ["A2", "A1", "B", "C", "D", "X"];

/* ---------- Общие утилиты ---------- */

export function normalizeDomain(url) {
  if (!url) return "";
  let u = String(url).trim().toLowerCase();
  u = u.replace(/^https?:\/\//, "").replace(/^www\./, "");
  u = u.split(/[/?#]/)[0];
  return u.replace(/[^a-z0-9.-]/g, "");
}

export function isValidNip(nip) {
  const d = String(nip || "").replace(/\D/g, "");
  if (d.length !== 10) return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += w[i] * Number(d[i]);
  const c = sum % 11;
  return c !== 10 && c === Number(d[9]);
}

export function normalizeCompanyName(s) {
  const map = { "\u0105": "a", "\u0107": "c", "\u0119": "e", "\u0142": "l", "\u0144": "n", "\u00f3": "o", "\u015b": "s", "\u017a": "z", "\u017c": "z" };
  let n = String(s || "").toLowerCase().replace(/[\u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c]/g, (c) => map[c] || c);
  n = n.replace(/\b(spolka z ograniczona odpowiedzialnoscia|sp\.? ?z ?o\.? ?o\.?|s\.? ?k\.? ?a\.?|sp\.? ?j\.?|spolka jawna|spolka komandytowa|s\.? ?c\.?|s\.? ?a\.?|z ?o\.? ?o\.?|ltd|gmbh)\b/g, " ");
  return n.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function dedupeKey(lead) {
  if (lead.nip && isValidNip(lead.nip)) return "nip:" + String(lead.nip).replace(/\D/g, "");
  const d = normalizeDomain(lead.website);
  if (d) return "dom:" + d;
  const n = normalizeCompanyName(lead.name);
  if (n) return "name:" + n + "|" + String(lead.city || "").toLowerCase();
  return "rnd:" + Math.random().toString(36).slice(2);
}

export function dedupeLeads(list) {
  const map = new Map();
  for (const lead of list || []) {
    const k = dedupeKey(lead);
    if (!map.has(k)) { map.set(k, lead); continue; }
    const prev = map.get(k);
    const merged = Object.assign({}, prev);
    for (const c of CSV_COLUMNS) if (!merged[c] && lead[c]) merged[c] = lead[c];
    const srcs = new Set([prev.source, lead.source].filter(Boolean).join(",").split(",").map((s) => s.trim()).filter(Boolean));
    merged.source = Array.from(srcs).join(", ");
    map.set(k, merged);
  }
  return Array.from(map.values());
}

export function csvEscape(v, sep) {
  const s = v == null ? "" : String(v);
  if (s === "") return "";
  if (s.includes('"') || s.includes(sep) || s.includes("\n") || s.includes("\r")) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function toCsv(rows, columns, sep) {
  const s = sep || ";";
  const cols = columns || CSV_COLUMNS;
  const head = cols.join(s);
  const body = (rows || []).map((r) => cols.map((c) => csvEscape(r[c], s)).join(s));
  return "\ufeff" + [head].concat(body).join("\r\n") + "\r\n";
}

export function parseCsv(text) {
  let s = String(text || "").replace(/^\ufeff/, "");
  if (!s.trim()) return { columns: [], rows: [] };
  const firstLine = s.split(/\r?\n/)[0];
  const sep = (firstLine.split(";").length > firstLine.split(",").length) ? ";" : ",";
  const rows = []; let cur = []; let field = ""; let inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === sep) { cur.push(field); field = ""; }
    else if (ch === "\n") { cur.push(field); field = ""; rows.push(cur); cur = []; }
    else if (ch !== "\r") field += ch;
  }
  if (field !== "" || cur.length) { cur.push(field); rows.push(cur); }
  if (!rows.length) return { columns: [], rows: [] };
  const columns = rows[0].map((h) => h.trim());
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length === 1 && rows[i][0].trim() === "") continue;
    const obj = {};
    columns.forEach((c, j) => { obj[c] = (rows[i][j] || "").trim(); });
    out.push(obj);
  }
  return { columns, rows: out };
}

export async function pool(items, size, worker) {
  const out = new Array(items.length);
  let idx = 0;
  const n = Math.max(1, Math.min(size, items.length || 1));
  const runners = new Array(n).fill(0).map(async () => {
    while (true) {
      const i = idx++;
      if (i >= items.length) return;
      try { out[i] = await worker(items[i], i); }
      catch (e) { out[i] = { __error: e && e.message ? e.message : String(e) }; }
    }
  });
  await Promise.all(runners);
  return out;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ---------- Состояние ---------- */

const state = {
  leads: [],
  running: false,
  stop: false,
  filterTiers: new Set(),
  filterText: ""
};

function settings() {
  return {
    aiProvider: $("aiProvider").value,
    aiModel: $("aiModel").value.trim(),
    aiKey: $("aiKey").value.trim(),
    aiBase: $("aiBase").value.trim(),
    ceidgToken: $("ceidgToken").value.trim(),
    placesKey: $("placesKey").value.trim()
  };
}

function saveSettings() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(settings())); return true; }
  catch { return false; }
}

function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(LS_KEY) || "{}"); } catch { s = {}; }
  if (s.aiProvider && AI_PROVIDERS[s.aiProvider]) $("aiProvider").value = s.aiProvider;
  $("aiModel").value = s.aiModel || AI_PROVIDERS[$("aiProvider").value].model;
  $("aiKey").value = s.aiKey || "";
  $("aiBase").value = s.aiBase || "";
  $("ceidgToken").value = s.ceidgToken || "";
  $("placesKey").value = s.placesKey || "";
}

/* ---------- Журнал и прогресс ---------- */

function logLine(msg, cls) {
  const el = $("log");
  if (el.dataset.fresh !== "1") { el.textContent = ""; el.dataset.fresh = "1"; }
  const t = new Date().toLocaleTimeString("ru-RU", { hour12: false });
  const span = document.createElement("span");
  if (cls) span.className = cls;
  span.textContent = t + "  " + msg + "\n";
  el.appendChild(span);
  el.scrollTop = el.scrollHeight;
}
function setStage(t) { $("stageText").textContent = t || ""; }
function setBar(p) { $("barFill").style.width = Math.max(0, Math.min(100, p)) + "%"; }

/* ---------- Сетевые вызовы ---------- */

async function api(path, payload) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("Сервер вернул не JSON (" + r.status + "): " + text.slice(0, 120)); }
  return data;
}

/* ---------- Этап 1: сбор кандидатов ---------- */

function selectedPkd() {
  return Array.from(document.querySelectorAll("#pkdChips input:checked")).map((i) => i.value);
}

function queryLines() {
  return $("queries").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

async function collectCeidg(cfg, out) {
  const codes = selectedPkd();
  if (!codes.length) { logLine("CEIDG: не выбран ни один код PKD — пропускаю.", "warn"); return; }
  const pages = Math.max(1, Math.min(20, Number($("ceidgPages").value) || 1));
  const voiv = $("ceidgVoiv").value;
  for (const code of codes) {
    for (let p = 1; p <= pages; p++) {
      if (state.stop) return;
      const res = await api("/api/search", {
        source: "ceidg", pkd: code, page: p, limit: 25,
        wojewodztwo: voiv || undefined, ceidgToken: cfg.ceidgToken
      });
      if (!res.ok) { logLine("CEIDG " + code + ": " + res.error, "err"); return; }
      out.push.apply(out, res.leads);
      logLine("CEIDG " + code + " стр." + p + ": +" + res.leads.length, "ok");
      if (!res.leads.length) break;
      if (out.length >= cfg.maxLeads * 3) return;
    }
  }
}

async function collectPlaces(cfg, out) {
  const qs = queryLines();
  if (!qs.length) { logLine("Google Maps: нет запросов — пропускаю.", "warn"); return; }
  for (const q of qs) {
    if (state.stop) return;
    const res = await api("/api/search", { source: "places", query: q, limit: 20, placesKey: cfg.placesKey });
    if (!res.ok) { logLine("Google Maps: " + res.error, "err"); return; }
    out.push.apply(out, res.leads);
    logLine('Google Maps "' + q + '": +' + res.leads.length, "ok");
    if (out.length >= cfg.maxLeads * 3) return;
  }
}

async function collectOverpass(cfg, out) {
  const qs = queryLines();
  const area = $("osmArea").value.trim();
  // Overpass ищет по названию — нужны короткие ключевые слова, а не фразы
  const seeds = new Set();
  for (const q of qs) {
    const w = q.toLowerCase()
      .replace(/[^a-z\u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c ]/g, " ")
      .split(/\s+/)
      .filter((x) => x.length > 4 && !["hurtownia", "sklep", "przemys\u0142owych", "zamienne"].includes(x));
    if (w.length) seeds.add(w[0]);
  }
  if (!seeds.size) { seeds.add("w\u0119\u017c"); seeds.add("hydraulik"); }
  let osmFails = 0;
  for (const kw of seeds) {
    if (state.stop) return;
    const res = await api("/api/search", { source: "overpass", query: kw, areaName: area || undefined });
    if (!res.ok) {
      osmFails++;
      logLine("OSM: " + res.error, "warn");
      if (osmFails >= 2) {
        logLine("OSM \u043e\u0442\u043a\u0430\u0437\u044b\u0432\u0430\u0435\u0442 \u043f\u043e\u0434\u0440\u044f\u0434 \u2014 \u043e\u0441\u0442\u0430\u043b\u044c\u043d\u044b\u0435 \u0441\u043b\u043e\u0432\u0430 \u043f\u0440\u043e\u043f\u0443\u0441\u043a\u0430\u044e.", "err");
        return;
      }
      continue;
    }
    out.push.apply(out, res.leads);
    logLine('OSM "' + kw + '": +' + res.leads.length + (res.engine ? " \u00b7 " + res.engine : ""), "ok");
    if (out.length >= cfg.maxLeads * 3) return;
  }
}

async function collectWeb(cfg, out) {
  const qs = queryLines();
  if (!qs.length) { logLine("\u0412\u0435\u0431-\u043f\u043e\u0438\u0441\u043a: \u043d\u0435\u0442 \u0437\u0430\u043f\u0440\u043e\u0441\u043e\u0432 \u2014 \u043f\u0440\u043e\u043f\u0443\u0441\u043a\u0430\u044e.", "warn"); return; }
  let fails = 0;
  for (const q of qs) {
    if (state.stop) return;
    const res = await api("/api/search", { source: "web", query: q, limit: 25 });
    if (!res.ok) {
      fails++;
      logLine("\u0412\u0435\u0431-\u043f\u043e\u0438\u0441\u043a: " + res.error, "warn");
      if (fails >= 3) { logLine("\u0412\u0435\u0431-\u043f\u043e\u0438\u0441\u043a \u043e\u0442\u043a\u0430\u0437\u044b\u0432\u0430\u0435\u0442 \u043f\u043e\u0434\u0440\u044f\u0434 \u2014 \u043e\u0441\u0442\u0430\u043b\u044c\u043d\u044b\u0435 \u0437\u0430\u043f\u0440\u043e\u0441\u044b \u043f\u0440\u043e\u043f\u0443\u0441\u043a\u0430\u044e.", "err"); return; }
      continue;
    }
    fails = 0;
    out.push.apply(out, res.leads);
    logLine('\u0412\u0435\u0431-\u043f\u043e\u0438\u0441\u043a "' + q + '": +' + res.leads.length +
            (res.engine ? " \u00b7 " + res.engine : ""), "ok");
    if (out.length >= cfg.maxLeads * 3) return;
  }
}

async function collectListing(cfg, out) {
  const urls = $("listingUrls").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!urls.length) { logLine("\u041a\u0430\u0442\u0430\u043b\u043e\u0433\u0438: \u043d\u0435\u0442 \u0430\u0434\u0440\u0435\u0441\u043e\u0432 \u2014 \u043f\u0440\u043e\u043f\u0443\u0441\u043a\u0430\u044e.", "warn"); return; }
  for (const u of urls) {
    if (state.stop) return;
    const res = await api("/api/search", { source: "listing", query: u, limit: 60 });
    if (!res.ok) { logLine("\u041a\u0430\u0442\u0430\u043b\u043e\u0433 " + u + ": " + res.error, "warn"); continue; }
    out.push.apply(out, res.leads);
    logLine("\u041a\u0430\u0442\u0430\u043b\u043e\u0433 " + u + ": +" + res.leads.length +
            (res.engine ? " (" + res.engine + ")" : ""), "ok");
    if (out.length >= cfg.maxLeads * 3) return;
  }
}

async function collectImport(out) {
  const raw = $("domainList").value;
  const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  // Аккуратные строки: один домен или одно название в строке.
  const tidy = lines.filter((l) => !/\s/.test(l) || !/\.[a-z]{2,}/i.test(l));
  for (const line of tidy) {
    const looksDomain = /\.[a-z]{2,}/i.test(line) && !/\s/.test(line);
    out.push({
      name: looksDomain ? line.replace(/^https?:\/\//, "").replace(/^www\./, "") : line,
      nip: "", city: "", address: "", industry: "",
      website: looksDomain ? line : "",
      contact_person: "", email: "", phone: "",
      source: "\u0421\u0432\u043e\u0439 \u0441\u043f\u0438\u0441\u043e\u043a", notes: ""
    });
  }
  // Мешанина: вставленная выдача из браузера — домены вытащит сервер.
  const messy = lines.some((l) => /\s/.test(l) && /\.[a-z]{2,}/i.test(l));
  if (messy) {
    const res = await api("/api/search", { source: "text", text: raw });
    if (res.ok) {
      out.push.apply(out, res.leads);
      logLine("\u0418\u0437 \u0432\u0441\u0442\u0430\u0432\u043b\u0435\u043d\u043d\u043e\u0433\u043e \u0442\u0435\u043a\u0441\u0442\u0430: +" + res.leads.length, "ok");
    } else {
      logLine("\u0412\u0441\u0442\u0430\u0432\u043b\u0435\u043d\u043d\u044b\u0439 \u0442\u0435\u043a\u0441\u0442: " + res.error, "warn");
    }
  }
  if (window.__csvImported && window.__csvImported.length) {
    out.push.apply(out, window.__csvImported);
  }
}

/* ---------- Главный конвейер ---------- */

async function run() {
  if (state.running) return;
  state.running = true; state.stop = false;
  $("btnRun").disabled = true; $("btnStop").disabled = false;
  $("log").dataset.fresh = "0";
  setBar(0);

  const cfg = Object.assign(settings(), {
    maxLeads: Math.max(5, Math.min(400, Number($("maxLeads").value) || 60)),
    concurrency: Math.max(1, Math.min(8, Number($("concurrency").value) || 4)),
    enrich: $("optEnrich").checked,
    useAi: $("optAi").checked,
    official: $("optOfficial").checked
  });

  try {
    /* --- 1. Сбор --- */
    setStage("\u0421\u043e\u0431\u0438\u0440\u0430\u044e \u043a\u043e\u043c\u043f\u0430\u043d\u0438\u0438");
    logLine("\u0417\u0430\u043f\u0443\u0441\u043a. \u041b\u0438\u043c\u0438\u0442 " + cfg.maxLeads + " \u043a\u043e\u043c\u043f\u0430\u043d\u0438\u0439.");
    const raw = [];
    if ($("srcImport").checked) await collectImport(raw);
    if ($("srcWeb").checked) await collectWeb(cfg, raw);
    if ($("srcListing").checked) await collectListing(cfg, raw);
    if ($("srcCeidg").checked)  await collectCeidg(cfg, raw);
    if ($("srcPlaces").checked) await collectPlaces(cfg, raw);
    if ($("srcOverpass").checked) await collectOverpass(cfg, raw);

    if (!raw.length) {
      logLine("\u041d\u0438\u0447\u0435\u0433\u043e \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043e. \u041f\u0440\u043e\u0432\u0435\u0440\u044c\u0442\u0435 \u0438\u0441\u0442\u043e\u0447\u043d\u0438\u043a\u0438 \u0438 \u043a\u043b\u044e\u0447\u0438.", "err");
      setStage(""); return;
    }
    setBar(15);

    /* --- 2. Дедупликация --- */
    let leads = dedupeLeads(raw);
    logLine("\u0421\u043e\u0431\u0440\u0430\u043d\u043e " + raw.length + ", \u043f\u043e\u0441\u043b\u0435 \u0443\u0434\u0430\u043b\u0435\u043d\u0438\u044f \u0434\u0443\u0431\u043b\u0435\u0439 " + leads.length + ".", "ok");
    if (leads.length > cfg.maxLeads) {
      leads = leads.slice(0, cfg.maxLeads);
      logLine("\u041e\u0431\u0440\u0435\u0437\u0430\u043d\u043e \u0434\u043e \u043b\u0438\u043c\u0438\u0442\u0430: " + leads.length + ".", "warn");
    }
    setBar(20);

    /* --- 3. Проверка сайтов --- */
    if (cfg.enrich) {
      setStage("\u0417\u0430\u0445\u043e\u0436\u0443 \u043d\u0430 \u0441\u0430\u0439\u0442\u044b");
      const withSite = leads.filter((l) => l.website);
      logLine("\u041f\u0440\u043e\u0432\u0435\u0440\u044f\u044e \u0441\u0430\u0439\u0442\u043e\u0432: " + withSite.length + " \u0438\u0437 " + leads.length + ".");
      let done = 0;
      const batches = [];
      for (let i = 0; i < withSite.length; i += cfg.concurrency) {
        batches.push(withSite.slice(i, i + cfg.concurrency));
      }
      for (const batch of batches) {
        if (state.stop) break;
        const res = await api("/api/enrich", {
          items: batch.map((l) => ({ website: l.website, nip: l.nip || "", official: cfg.official }))
        });
        const results = (res && res.results) || [];
        batch.forEach((lead, i) => {
          const e = results[i];
          if (!e) return;
          if (!e.ok) { lead.notes = (lead.notes ? lead.notes + " | " : "") + "\u0421\u0430\u0439\u0442 \u043d\u0435 \u043e\u0442\u043a\u0440\u044b\u043b\u0441\u044f"; lead.__enrichError = e.error; return; }
          if (!lead.email && e.emails && e.emails.length) lead.email = e.emails[0];
          if (e.emails && e.emails.length > 1) lead.__altEmails = e.emails.slice(1, 3).join(", ");
          if (!lead.phone && e.phones && e.phones.length) lead.phone = e.phones[0];
          if (!lead.nip && e.nips && e.nips.length) lead.nip = e.nips[0];
          if (!lead.contact_person && e.contact_person) lead.contact_person = e.contact_person;
          lead.title = e.title || "";
          lead.description = e.description || "";
          lead.text = e.text || "";
          // Официальные данные реестров — перекрывают догадки с сайта
          if (e.official && e.official.found) {
            lead.official = e.official;
            if (e.official.legalName) lead.name = e.official.legalName;
            if (e.official.nip) lead.nip = e.official.nip;
            if (e.official.city && !lead.city) lead.city = e.official.city;
            if (e.official.address && !lead.address) lead.address = e.official.address;
            if (e.official.pkdText) lead.pkdText = e.official.pkdText;
            if (e.official.krs) lead.notes = (lead.notes ? lead.notes + " | " : "") + "KRS " + e.official.krs;
          }
        });
        done += batch.length;
        setBar(20 + Math.round((done / Math.max(1, withSite.length)) * 40));
        setStage("\u0417\u0430\u0445\u043e\u0436\u0443 \u043d\u0430 \u0441\u0430\u0439\u0442\u044b " + done + "/" + withSite.length);
      }
      const okCount = leads.filter((l) => l.text).length;
      logLine("\u0421\u0430\u0439\u0442\u044b \u043f\u0440\u043e\u0447\u0438\u0442\u0430\u043d\u044b: " + okCount + ".", "ok");
    }
    setBar(60);

    /* --- 4. Классификация --- */
    setStage("\u041a\u043b\u0430\u0441\u0441\u0438\u0444\u0438\u0446\u0438\u0440\u0443\u044e");
    const aiOn = cfg.useAi && !!cfg.aiKey;
    if (cfg.useAi && !cfg.aiKey) logLine("\u041a\u043b\u044e\u0447\u0430 \u0418\u0418 \u043d\u0435\u0442 \u2014 \u0440\u0430\u0431\u043e\u0442\u0430\u044e \u043f\u043e \u0432\u0441\u0442\u0440\u043e\u0435\u043d\u043d\u044b\u043c \u043f\u0440\u0430\u0432\u0438\u043b\u0430\u043c.", "warn");

    let cls = 0; let warned = false;
    await pool(leads, aiOn ? cfg.concurrency : 8, async (lead) => {
      if (state.stop) return;
      const res = await api("/api/classify", {
        lead: {
          name: lead.name, website: lead.website, city: lead.city,
          industry: lead.industry, pkdText: lead.pkdText, title: lead.title,
          description: lead.description, text: lead.text, notes: lead.notes, source: lead.source,
          email: lead.email, phone: lead.phone, nip: lead.nip, official: lead.official || null
        },
        ai: { enabled: aiOn, provider: cfg.aiProvider, apiKey: cfg.aiKey, model: cfg.aiModel, baseUrl: cfg.aiBase }
      });
      const r = (res && res.result) || {};
      lead.tier = r.tier || "D";
      lead.confidence = r.confidence != null ? r.confidence : "";
      lead.dlaczego = r.dlaczego || "";
      lead.nastepny_krok = r.nastepny_krok || "";
      lead.score = r.score != null ? r.score : "";
      lead.scoreParts = r.scoreParts || [];
      if (r.industry && !lead.industry) lead.industry = r.industry;
      if (r.contact_person && !lead.contact_person) lead.contact_person = r.contact_person;
      if (res && res.warning && !warned) { warned = true; logLine("\u0418\u0418: " + res.warning, "warn"); }
      cls++;
      setBar(60 + Math.round((cls / leads.length) * 38));
      setStage("\u041a\u043b\u0430\u0441\u0441\u0438\u0444\u0438\u0446\u0438\u0440\u0443\u044e " + cls + "/" + leads.length);
    });

    /* --- 5. Готово --- */
    // Сортировка: сначала тир, внутри тира — скор пригодности
    leads.sort((a, b) => {
      const d = TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier);
      if (d !== 0) return d;
      const ds = (Number(b.score) || 0) - (Number(a.score) || 0);
      if (ds !== 0) return ds;
      return (Number(b.confidence) || 0) - (Number(a.confidence) || 0);
    });
    state.leads = dedupeLeads(state.leads.concat(leads));
    setBar(100);

    const counts = {};
    for (const t of TIER_ORDER) counts[t] = leads.filter((l) => l.tier === t).length;
    logLine("\u0413\u043e\u0442\u043e\u0432\u043e. A2:" + counts.A2 + " A1:" + counts.A1 + " B:" + counts.B +
            " C:" + counts.C + " D:" + counts.D + " X:" + counts.X, "ok");
    const good = counts.A2 + counts.A1 + counts.B;
    logLine("\u0412 \u0440\u0430\u0431\u043e\u0442\u0443 \u0433\u043e\u0434\u044f\u0442\u0441\u044f: " + good + ". \u041e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 \u0432\u043a\u043b\u0430\u0434\u043a\u0443 \u00ab\u0420\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442\u044b\u00bb.", "ok");
    setStage("\u0413\u043e\u0442\u043e\u0432\u043e");
    render();
    if (good > 0) switchTab("results");
  } catch (e) {
    logLine("\u0421\u0431\u043e\u0439: " + (e && e.message ? e.message : String(e)), "err");
    setStage("\u041e\u0448\u0438\u0431\u043a\u0430");
  } finally {
    state.running = false;
    $("btnRun").disabled = false; $("btnStop").disabled = true;
  }
}

/* ---------- Рендер результатов ---------- */

function visibleLeads() {
  return state.leads.filter((l) => {
    if (state.filterTiers.size && !state.filterTiers.has(l.tier)) return false;
    if (state.filterText) {
      const hay = (l.name + " " + l.city + " " + l.website + " " + (l.industry || "")).toLowerCase();
      if (!hay.includes(state.filterText)) return false;
    }
    return true;
  });
}

function render() {
  $("tabCount").textContent = String(state.leads.length);

  const counts = {};
  for (const t of TIER_ORDER) counts[t] = state.leads.filter((l) => l.tier === t).length;
  const workable = counts.A2 + counts.A1 + counts.B;
  $("stats").innerHTML =
    '<div class="stat good"><div class="stat-n">' + counts.A2 + '</div><div class="stat-l">A2 — лучший таргет</div></div>' +
    '<div class="stat info"><div class="stat-n">' + counts.A1 + '</div><div class="stat-l">A1 — второй источник</div></div>' +
    '<div class="stat warn"><div class="stat-n">' + counts.B + '</div><div class="stat-l">B — квалифицировать</div></div>' +
    '<div class="stat"><div class="stat-n">' + counts.C + '</div><div class="stat-l">C — смежные</div></div>' +
    '<div class="stat bad"><div class="stat-n">' + (counts.D + counts.X) + '</div><div class="stat-l">Отсеяно</div></div>' +
    '<div class="stat"><div class="stat-n">' + workable + '</div><div class="stat-l">Всего в работу</div></div>';

  const fc = $("tierFilter");
  if (fc.childElementCount === 0) {
    fc.innerHTML = TIER_ORDER.map((t) =>
      '<label class="chip"><input type="checkbox" value="' + t + '"> ' + esc(TIER_META[t].label) + '</label>'
    ).join("");
    fc.addEventListener("change", () => {
      state.filterTiers = new Set(
        Array.from(fc.querySelectorAll("input:checked")).map((i) => i.value)
      );
      renderTable();
    });
  }
  renderTable();
}

function renderTable() {
  const rows = visibleLeads();
  const area = $("resultsArea");
  if (!state.leads.length) {
    area.innerHTML = '<div class="card"><div class="empty"><div class="empty-t">Пока пусто</div>' +
      '<p>Откройте вкладку «Поиск» и нажмите «Найти лидов».</p></div></div>';
    return;
  }
  if (!rows.length) {
    area.innerHTML = '<div class="card"><div class="empty"><div class="empty-t">Ничего не подходит под фильтр</div>' +
      '<p>Снимите часть фильтров или очистите поисковую строку.</p></div></div>';
    return;
  }
  const body = rows.map((l) => {
    const mail = l.email ? '<a href="mailto:' + esc(l.email) + '">' + esc(l.email) + "</a>" : '<span class="muted">нет почты</span>';
    const tel = l.phone ? '<a href="tel:' + esc(String(l.phone).replace(/\s/g, "")) + '">' + esc(l.phone) + "</a>" : '<span class="muted">нет телефона</span>';
    const site = l.website ? '<a href="' + esc(l.website) + '" target="_blank" rel="noopener">' + esc(normalizeDomain(l.website)) + "</a>" : "";
    const person = l.contact_person ? esc(l.contact_person) + "<br>" : "";
    const sub = [l.city, l.nip ? "NIP " + l.nip : ""].filter(Boolean).join(" · ");
    const off = l.official && l.official.found
      ? '<span class="vmark" title="' + esc((l.official.legalName || "") + " · VAT " + (l.official.vatStatus || "?") +
          (l.official.pkdText ? " · PKD " + l.official.pkdText : "")) + '">реестр</span>'
      : "";
    const sc = l.score === "" || l.score == null
      ? ""
      : '<div class="score-n">' + esc(l.score) + "</div>" +
        '<div class="score-b"><i style="width:' + Math.max(0, Math.min(100, Number(l.score) || 0)) + '%"></i></div>';
    return "<tr>" +
      '<td><span class="badge ' + esc(l.tier) + '">' + esc(l.tier) + "</span>" +
        (l.confidence !== "" ? '<div class="conf">' + esc(l.confidence) + "%</div>" : "") + "</td>" +
      '<td class="c-score" title="' + esc((l.scoreParts || []).join("\n")) + '">' + sc + "</td>" +
      '<td class="c-name">' + esc(l.name) + "<small>" + esc(sub) + (sub && site ? " · " : "") + site +
        (off ? " · " + off : "") + "</small></td>" +
      '<td class="c-contact">' + person + mail + "<br>" + tel + "</td>" +
      '<td class="c-why">' + esc(l.dlaczego) + "</td>" +
      '<td class="c-why">' + esc(l.nastepny_krok) + "</td>" +
      "</tr>";
  }).join("");

  area.innerHTML = '<div class="table-wrap"><table><thead><tr>' +
    '<th>Тир</th><th title="0..100 — насколько уверенно можно звонить сейчас">Скор</th>' +
    "<th>Компания</th><th>Контакты</th><th>Почему</th><th>Следующий шаг</th>" +
    "</tr></thead><tbody>" + body + "</tbody></table></div>";
}

/* ---------- Экспорт ---------- */

function tierAllowed(tier, mode) {
  if (mode === "ALL") return true;
  if (mode === "A") return tier === "A1" || tier === "A2";
  if (mode === "AB") return ["A1", "A2", "B"].includes(tier);
  return ["A1", "A2", "B", "C"].includes(tier);
}

export function buildCrmRows(leads, mode) {
  return leads.filter((l) => tierAllowed(l.tier, mode)).map((l) => {
    const extra = [];
    if (l.tier) extra.push("TIER " + l.tier + (l.confidence !== "" && l.confidence != null ? " (" + l.confidence + "%)" : ""));
    if (l.score !== "" && l.score != null) extra.push("SCORE " + l.score);
    if (l.official && l.official.found) {
      extra.push("\u0420\u0435\u0435\u0441\u0442\u0440: " + [l.official.legalName, l.official.vatStatus ? "VAT " + l.official.vatStatus : "",
        l.official.pkdText ? "PKD " + l.official.pkdText : ""].filter(Boolean).join(", "));
    }
    if (l.dlaczego) extra.push(l.dlaczego);
    if (l.nastepny_krok) extra.push("\u0428\u0430\u0433: " + l.nastepny_krok);
    if (l.__altEmails) extra.push("\u0415\u0449\u0451 \u043f\u043e\u0447\u0442\u044b: " + l.__altEmails);
    if (l.notes) extra.push(l.notes);
    const row = {};
    for (const c of CSV_COLUMNS) row[c] = l[c] || "";
    row.notes = extra.join(" | ");
    return row;
  });
}

function download(name, text) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/* ---------- Проверка ключей ---------- */

function setKeyStatus(id, cls, text) {
  const el = $(id);
  el.innerHTML = '<span class="dot ' + cls + '"></span><span>' + esc(text) + "</span>";
}

async function testAi() {
  const s = settings();
  if (!s.aiKey) return setKeyStatus("statAi", "err", "\u041a\u043b\u044e\u0447 \u043d\u0435 \u0432\u0432\u0435\u0434\u0451\u043d");
  setKeyStatus("statAi", "busy", "\u041f\u0440\u043e\u0432\u0435\u0440\u044f\u044e...");
  try {
    const res = await api("/api/classify", {
      lead: { name: "Hurtownia W\u0119\u017cy Test", website: "https://example.pl",
              text: "Hurtownia w\u0119\u017cy przemys\u0142owych, z\u0142\u0105czki, opaski. Sklep internetowy, sprzeda\u017c hurtowa i detaliczna." },
      ai: { enabled: true, provider: s.aiProvider, apiKey: s.aiKey, model: s.aiModel, baseUrl: s.aiBase }
    });
    if (res.engine === "ai") setKeyStatus("statAi", "ok", "\u0420\u0430\u0431\u043e\u0442\u0430\u0435\u0442. \u0422\u0435\u0441\u0442\u043e\u0432\u044b\u0439 \u0442\u0438\u0440: " + (res.result && res.result.tier));
    else setKeyStatus("statAi", "err", res.warning || "\u0418\u0418 \u043d\u0435 \u043e\u0442\u0432\u0435\u0442\u0438\u043b");
  } catch (e) { setKeyStatus("statAi", "err", e.message); }
}

async function testCeidg() {
  const s = settings();
  if (!s.ceidgToken) return setKeyStatus("statCeidg", "err", "\u0422\u043e\u043a\u0435\u043d \u043d\u0435 \u0432\u0432\u0435\u0434\u0451\u043d");
  setKeyStatus("statCeidg", "busy", "\u041f\u0440\u043e\u0432\u0435\u0440\u044f\u044e...");
  try {
    const res = await api("/api/search", { source: "ceidg", pkd: "4674Z", limit: 1, page: 1, ceidgToken: s.ceidgToken });
    if (res.ok) setKeyStatus("statCeidg", "ok", "\u0420\u0430\u0431\u043e\u0442\u0430\u0435\u0442. \u041d\u0430\u0439\u0434\u0435\u043d\u043e \u0437\u0430\u043f\u0438\u0441\u0435\u0439: " + (res.total || 0));
    else setKeyStatus("statCeidg", "err", res.error);
  } catch (e) { setKeyStatus("statCeidg", "err", e.message); }
}

async function testPlaces() {
  const s = settings();
  if (!s.placesKey) return setKeyStatus("statPlaces", "err", "\u041a\u043b\u044e\u0447 \u043d\u0435 \u0432\u0432\u0435\u0434\u0451\u043d");
  setKeyStatus("statPlaces", "busy", "\u041f\u0440\u043e\u0432\u0435\u0440\u044f\u044e...");
  try {
    const res = await api("/api/search", { source: "places", query: "hurtownia techniczna Warszawa", limit: 1, placesKey: s.placesKey });
    if (res.ok) setKeyStatus("statPlaces", "ok", "\u0420\u0430\u0431\u043e\u0442\u0430\u0435\u0442. \u041f\u0440\u0438\u043c\u0435\u0440: " + ((res.leads[0] && res.leads[0].name) || "\u2014"));
    else setKeyStatus("statPlaces", "err", res.error);
  } catch (e) { setKeyStatus("statPlaces", "err", e.message); }
}

/* ---------- Вкладки ---------- */

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((t) => {
    const on = t.dataset.tab === name;
    t.classList.toggle("is-active", on);
    t.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll(".panel").forEach((p) => {
    p.classList.toggle("is-active", p.id === "panel-" + name);
  });
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ---------- Инициализация ---------- */

function init() {
  // Вкладки
  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => switchTab(t.dataset.tab));
  });

  // PKD
  $("pkdChips").innerHTML = PKD_PRESETS.map((p) =>
    '<label class="chip' + (p.core ? " core" : "") + '" title="' + esc(p.label) + '">' +
    '<input type="checkbox" value="' + p.code + '"' + (p.core ? " checked" : "") + "> " +
    "<code>" + esc(p.dotted) + "</code> " + esc(p.label) + "</label>"
  ).join("");

  // Воеводства
  const vs = $("ceidgVoiv");
  VOIVODESHIPS.forEach((v) => {
    const o = document.createElement("option");
    o.value = v.slug; o.textContent = v.label;
    vs.appendChild(o);
  });

  // ИИ
  const ap = $("aiProvider");
  Object.keys(AI_PROVIDERS).forEach((k) => {
    const o = document.createElement("option");
    o.value = k; o.textContent = AI_PROVIDERS[k].label;
    ap.appendChild(o);
  });
  ap.addEventListener("change", () => {
    const p = AI_PROVIDERS[ap.value];
    $("aiModel").value = p.model;
    $("aiBaseWrap").hidden = ap.value !== "custom";
    $("aiKeyHint").textContent = p.keyUrl ? "\u0413\u0434\u0435 \u0432\u0437\u044f\u0442\u044c: " + p.keyUrl : "";
  });

  // Запросы
  $("queries").value = QUERY_PRESETS.join("\n");
  $("btnPresetQ").addEventListener("click", () => { $("queries").value = QUERY_PRESETS.join("\n"); });
  $("listingUrls").value = LISTING_PRESETS.join("\n");
  $("btnPresetL").addEventListener("click", () => { $("listingUrls").value = LISTING_PRESETS.join("\n"); });
  $("btnCityMix").addEventListener("click", () => {
    const base = queryLines().slice(0, 4);
    const out = [];
    for (const q of base) for (const v of VOIVODESHIPS) out.push(q + " " + v.city);
    $("queries").value = out.slice(0, 60).join("\n");
  });

  // Источники → показ блоков
  const sync = () => {
    $("cfgCeidg").hidden = !$("srcCeidg").checked;
    $("cfgImport").hidden = !$("srcImport").checked;
    $("cfgListing").hidden = !$("srcListing").checked;
    $("cfgQueries").hidden = !($("srcPlaces").checked || $("srcOverpass").checked || $("srcWeb").checked);
  };
  ["srcCeidg", "srcPlaces", "srcOverpass", "srcImport", "srcWeb", "srcListing"].forEach((id) => {
    $(id).addEventListener("change", sync);
  });
  sync();

  // CSV импорт
  $("csvFile").addEventListener("change", (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const parsed = parseCsv(String(rd.result || ""));
      window.__csvImported = parsed.rows.map((r) => {
        const o = {};
        for (const c of CSV_COLUMNS) o[c] = r[c] || "";
        if (!o.source) o.source = "\u0418\u043c\u043f\u043e\u0440\u0442 CSV";
        return o;
      }).filter((o) => o.name || o.website);
      logLine("\u0418\u0437 CSV \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043d\u043e \u0441\u0442\u0440\u043e\u043a: " + window.__csvImported.length, "ok");
      switchTab("search");
    };
    rd.readAsText(f, "utf-8");
  });

  // Кнопки
  $("btnRun").addEventListener("click", run);
  $("btnStop").addEventListener("click", () => {
    state.stop = true;
    logLine("\u041e\u0441\u0442\u0430\u043d\u043e\u0432\u043a\u0430 \u043f\u043e\u0441\u043b\u0435 \u0442\u0435\u043a\u0443\u0449\u0435\u0433\u043e \u0448\u0430\u0433\u0430...", "warn");
  });
  $("btnExport").addEventListener("click", () => {
    const rows = buildCrmRows(visibleLeads(), $("minTier").value);
    if (!rows.length) return alert("\u041d\u0435\u0447\u0435\u0433\u043e \u044d\u043a\u0441\u043f\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c.");
    download("silvotech-leady-" + stamp() + ".csv", toCsv(rows, CSV_COLUMNS, ";"));
  });
  $("btnExportFull").addEventListener("click", () => {
    const cols = ["tier", "score", "confidence", "dlaczego", "nastepny_krok"].concat(CSV_COLUMNS);
    const rows = visibleLeads();
    if (!rows.length) return alert("\u041d\u0435\u0447\u0435\u0433\u043e \u044d\u043a\u0441\u043f\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c.");
    download("silvotech-leady-full-" + stamp() + ".csv", toCsv(rows, cols, ";"));
  });
  $("btnClear").addEventListener("click", () => {
    if (!confirm("\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0432\u0441\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043d\u044b\u0435 \u043b\u0438\u0434\u044b?")) return;
    state.leads = []; render();
  });
  $("searchBox").addEventListener("input", (e) => {
    state.filterText = e.target.value.trim().toLowerCase();
    renderTable();
  });

  $("btnTestAi").addEventListener("click", testAi);
  $("btnTestCeidg").addEventListener("click", testCeidg);
  $("btnTestPlaces").addEventListener("click", testPlaces);
  $("btnSaveKeys").addEventListener("click", () => {
    const ok = saveSettings();
    $("statSave").innerHTML = '<span class="dot ' + (ok ? "ok" : "err") + '"></span><span>' +
      (ok ? "\u0421\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u043e \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435" : "\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0441\u043e\u0445\u0440\u0430\u043d\u0438\u0442\u044c") + "</span>";
  });
  $("btnWipeKeys").addEventListener("click", () => {
    if (!confirm("\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0432\u0441\u0435 \u043a\u043b\u044e\u0447\u0438?")) return;
    localStorage.removeItem(LS_KEY);
    ["aiKey", "aiBase", "ceidgToken", "placesKey"].forEach((id) => { $(id).value = ""; });
    $("statSave").innerHTML = '<span class="dot"></span><span>\u041a\u043b\u044e\u0447\u0438 \u0443\u0434\u0430\u043b\u0435\u043d\u044b</span>';
  });

  // Автосохранение
  ["aiProvider", "aiModel", "aiKey", "aiBase", "ceidgToken", "placesKey"].forEach((id) => {
    $(id).addEventListener("change", saveSettings);
  });

  loadSettings();
  ap.dispatchEvent(new Event("change"));
  loadSettings();
  render();
}

if (typeof document !== "undefined" && document.getElementById("pkdChips")) {
  init();
}
