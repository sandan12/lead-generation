// Проверка сайта компании: чем занимается + сбор контактов и NIP.
import {
  jsonResponse, readBody, fetchWithTimeout, htmlToText, extractTitle,
  extractMetaDescription, findInternalLinks, extractEmails, extractPhones,
  extractNips, extractRegon, extractContactPerson, toUrl, normalizeDomain
} from "./_lib/core.js";

export const config = { maxDuration: 30 };

const UA = "Mozilla/5.0 (compatible; SilvoTechLeadFinder/1.0; +https://silvotech.eu)";

async function grab(url, ms) {
  const r = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "pl,en;q=0.8"
    },
    redirect: "follow"
  }, ms || 11000);
  const ct = r.headers.get("content-type") || "";
  if (!r.ok) throw new Error("HTTP " + r.status);
  if (ct && !/text\/html|application\/xhtml|text\/plain/i.test(ct)) throw new Error("не HTML (" + ct.split(";")[0] + ")");
  const buf = await r.arrayBuffer();
  // Ограничиваем 1.5 МБ — больше не нужно и опасно для таймаута
  const slice = buf.byteLength > 1500000 ? buf.slice(0, 1500000) : buf;
  let html = new TextDecoder("utf-8", { fatal: false }).decode(slice);
  // Много старых польских сайтов в ISO-8859-2
  if (/charset=["']?(iso-8859-2|windows-1250)/i.test(html.slice(0, 2000))) {
    try {
      html = new TextDecoder("iso-8859-2", { fatal: false }).decode(slice);
    } catch { /* оставляем utf-8 */ }
  }
  return { html, finalUrl: r.url || url };
}

async function enrichOne(input) {
  const started = Date.now();
  const site = toUrl(input.website || "");
  const result = {
    ok: false,
    website: site,
    domain: normalizeDomain(site),
    title: "",
    description: "",
    text: "",
    emails: [],
    phones: [],
    nips: [],
    regon: "",
    contact_person: "",
    pagesRead: [],
    error: ""
  };
  if (!site) { result.error = "Нет сайта для проверки"; return result; }

  let home;
  try {
    home = await grab(site, 11000);
  } catch (e1) {
    // Пробуем http, если https не поднялся
    try {
      home = await grab(site.replace(/^https:/, "http:"), 9000);
    } catch (e2) {
      result.error = "Сайт недоступен: " + (e1.message || "") ;
      return result;
    }
  }

  const chunks = [];
  result.pagesRead.push(home.finalUrl);
  result.title = extractTitle(home.html);
  result.description = extractMetaDescription(home.html);
  chunks.push(htmlToText(home.html));

  // Страницы контактов и оффера — там NIP и адреса почты
  const links = findInternalLinks(home.html, home.finalUrl);
  const budget = Number(input.maxPages || 3);
  for (const link of links.slice(0, Math.max(0, budget - 1))) {
    if (Date.now() - started > 20000) break;
    try {
      const sub = await grab(link, 8000);
      result.pagesRead.push(link);
      chunks.push(htmlToText(sub.html));
    } catch { /* пропускаем битую страницу */ }
  }

  const all = chunks.join("\n\n");
  result.emails = extractEmails(all);
  result.phones = extractPhones(all);
  result.nips = extractNips(all);
  result.regon = extractRegon(all);
  result.contact_person = extractContactPerson(all);
  result.text = all.slice(0, 9000);
  result.ok = true;
  result.ms = Date.now() - started;
  return result;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return jsonResponse(res, 405, { ok: false, error: "Нужен POST" });
  let body;
  try { body = await readBody(req); } catch { return jsonResponse(res, 400, { ok: false, error: "Плохой JSON" }); }

  try {
    // Пачка из нескольких сайтов — качаем параллельно
    if (Array.isArray(body.items)) {
      const items = body.items.slice(0, 6);
      const out = await Promise.all(items.map((it) =>
        enrichOne(it).catch((e) => ({ ok: false, website: it.website || "", error: e.message || "сбой" }))
      ));
      return jsonResponse(res, 200, { ok: true, results: out });
    }
    const one = await enrichOne(body);
    return jsonResponse(res, 200, { ok: true, results: [one] });
  } catch (e) {
    return jsonResponse(res, 200, { ok: false, error: "Сбой проверки сайта: " + (e && e.message ? e.message : String(e)) });
  }
}

export const __test = { enrichOne, grab };
