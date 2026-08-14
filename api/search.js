// Сбор кандидатов из госреестра CEIDG, Google Maps и OpenStreetMap.
import {
  jsonResponse, readBody, fetchWithTimeout, clampInt,
  normalizeDomain, toUrl, extractEmails, extractPhones, isValidNip
} from "./_lib/core.js";
import { webSearchMulti, crawlListingDeep, extractDomainsFromText } from "./_lib/serp.js";

export const config = { maxDuration: 30 };

/* ---------------- Веб-поиск и каталоги (без ключей) ---------------- */

function mapOpen(x, src) {
  return {
    name: x.title || x.domain,
    nip: String(x.nip || ""),
    city: "",
    address: "",
    industry: String(x.snippet || "").slice(0, 200),
    website: x.url,
    contact_person: "",
    email: String(x.email || ""),
    phone: String(x.phone || ""),
    source: src,
    notes: ""
  };
}

async function searchWeb(body) {
  const q = String(body.query || "").trim();
  if (!q) return { ok: false, error: "Пустой поисковый запрос." };
  const out = await webSearchMulti(q, {
    limit: clampInt(body.limit, 1, 50, 25),
    engine: body.engine || ""
  });
  if (!out.ok) return { ok: false, error: out.error, tried: out.tried || [] };
  const leads = out.results.map((x) => mapOpen(x, "Веб-поиск")).filter((l) => l.website);
  return { ok: true, leads, total: leads.length, hasMore: false, engine: out.engine || "" };
}

async function searchListing(body) {
  const url = String(body.query || body.url || "").trim();
  if (!url) return { ok: false, error: "Не указан адрес страницы-списка." };
  const out = await crawlListingDeep(url, {
    limit: clampInt(body.limit, 1, 120, 60),
    maxProfiles: clampInt(body.maxProfiles, 0, 40, 18)
  });
  if (!out.ok) return { ok: false, error: out.error };
  const leads = out.results.map((x) => mapOpen(x, "Каталог")).filter((l) => l.website);
  let note = "";
  if (out.profiles) note = "карточек просмотрено: " + out.profiles;
  if (out.via && out.via !== "direct") note += (note ? ", " : "") + "через " + out.via;
  return { ok: true, leads, total: leads.length, hasMore: false, engine: note };
}

/* ---------------- Вставленный текст: ссылки из браузера ---------------- */

async function searchText(body) {
  const raw = String(body.text || body.query || "");
  if (!raw.trim()) return { ok: false, error: "Пустой текст." };
  const found = extractDomainsFromText(raw);
  const leads = found.map((x) => mapOpen(x, "Вставка")).filter((l) => l.website);
  if (!leads.length) {
    return { ok: false, error: "В тексте не нашлось ни одного адреса сайта компании." };
  }
  return { ok: true, leads, total: leads.length, hasMore: false };
}

/* ---------------- CEIDG (госреестр ИП, поиск по PKD) ---------------- */

function pick(obj, names) {
  if (!obj || typeof obj !== "object") return "";
  for (const n of names) {
    const v = obj[n];
    if (v == null) continue;
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
    if (Array.isArray(v) && v.length) {
      const first = v.find((x) => typeof x === "string" && x.trim());
      if (first) return first.trim();
    }
  }
  return "";
}

function ceidgAddress(a) {
  if (!a || typeof a !== "object") return { city: "", address: "" };
  const city = pick(a, ["miasto", "miejscowosc", "city"]);
  const street = pick(a, ["ulica", "street"]);
  const bud = pick(a, ["budynek", "nrBudynku", "building"]);
  const lok = pick(a, ["lokal", "nrLokalu", "apartment"]);
  const zip = pick(a, ["kod", "kodPocztowy", "zip"]);
  let line = street;
  if (bud) line += (line ? " " : "") + bud;
  if (lok) line += "/" + lok;
  const full = [zip, city].filter(Boolean).join(" ");
  return { city, address: [line, full].filter(Boolean).join(", ") };
}

function ceidgPkdText(f) {
  const raw = f.pkd || f.pkdy || f.kodyPkd;
  const main = pick(f, ["pkdGlowny", "pkdGlowne", "mainPkd"]);
  const list = [];
  if (main) list.push(main);
  if (Array.isArray(raw)) {
    for (const p of raw) {
      if (typeof p === "string") list.push(p);
      else if (p && typeof p === "object") {
        const c = pick(p, ["kod", "code", "pkd"]);
        const n = pick(p, ["nazwa", "name", "opis"]);
        if (c || n) list.push([c, n].filter(Boolean).join(" "));
      }
    }
  }
  return Array.from(new Set(list)).slice(0, 8).join("; ");
}

function mapCeidg(f) {
  const addr = ceidgAddress(f.adresDzialalnosci || f.adresGlownegoMiejscaWykonywaniaDzialalnosci || f.adres);
  const owner = f.wlasciciel || f.wspolnik || {};
  const person = [pick(owner, ["imie", "firstName"]), pick(owner, ["nazwisko", "lastName"])]
    .filter(Boolean).join(" ");
  const site = pick(f, ["www", "stronaWww", "website", "adresWww"]);
  const nipRaw = pick(f, ["nip", "NIP"]) || pick(owner, ["nip"]);
  const nip = String(nipRaw).replace(/\D/g, "");
  return {
    name: pick(f, ["nazwa", "name", "firma"]) || person,
    nip: isValidNip(nip) ? nip : nip.slice(0, 10),
    city: addr.city,
    address: addr.address,
    industry: ceidgPkdText(f),
    pkdText: ceidgPkdText(f),
    website: toUrl(site),
    contact_person: person,
    email: pick(f, ["email", "adresEmail", "mail"]),
    phone: pick(f, ["telefon", "phone", "tel"]),
    source: "CEIDG",
    notes: ""
  };
}

async function searchCeidg(body) {
  const token = String(body.ceidgToken || "").trim();
  if (!token) {
    return { ok: false, error: "Нет токена CEIDG. Вкладка «Ключи» → токен dane.biznes.gov.pl (бесплатный)." };
  }
  const pkd = String(body.pkd || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  if (!pkd) return { ok: false, error: "Не указан код PKD." };

  const params = new URLSearchParams();
  params.set("pkd", pkd);
  params.set("status", "AKTYWNY");
  params.set("limit", String(clampInt(body.limit, 1, 50, 25)));
  params.set("page", String(clampInt(body.page, 1, 200, 1)));
  if (body.wojewodztwo) params.set("wojewodztwo", String(body.wojewodztwo));
  if (body.city) params.set("miasto", String(body.city));

  const url = "https://dane.biznes.gov.pl/api/ceidg/v3/firmy?" + params.toString();
  let r;
  try {
    r = await fetchWithTimeout(url, {
      headers: { "Authorization": "Bearer " + token, "Accept": "application/json" }
    }, 20000);
  } catch (e) {
    return { ok: false, error: "CEIDG не ответил: " + (e.message || "timeout") };
  }
  if (r.status === 401 || r.status === 403) {
    return { ok: false, error: "CEIDG отклонил токен (" + r.status + "). Проверьте ключ и срок его действия." };
  }
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return { ok: false, error: "CEIDG ошибка " + r.status + ": " + t.slice(0, 200) };
  }
  let data;
  try { data = await r.json(); } catch { return { ok: false, error: "CEIDG вернул не JSON." }; }

  const arr = data.firmy || data.items || data.content || [];
  const leads = (Array.isArray(arr) ? arr : []).map(mapCeidg).filter((l) => l.name);
  const total = Number(data.count || data.totalElements || leads.length) || leads.length;
  return { ok: true, leads, total, hasMore: leads.length > 0 && (clampInt(body.page, 1, 200, 1) * clampInt(body.limit, 1, 50, 25)) < total };
}

/* ---------------- Google Places (New) ---------------- */

function mapPlace(p) {
  const name = (p.displayName && p.displayName.text) || "";
  const addr = p.formattedAddress || "";
  let city = "";
  const m = /\d{2}-\d{3}\s+([^,]+)/.exec(addr);
  if (m) city = m[1].trim();
  else {
    const parts = addr.split(",").map((s) => s.trim());
    if (parts.length >= 2) city = parts[parts.length - 2].replace(/^\d{2}-\d{3}\s*/, "");
  }
  const type = (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) ||
               (Array.isArray(p.types) ? p.types.slice(0, 3).join(", ") : "");
  return {
    name,
    nip: "",
    city,
    address: addr,
    industry: type,
    website: toUrl(p.websiteUri || ""),
    contact_person: "",
    email: "",
    phone: p.nationalPhoneNumber || p.internationalPhoneNumber || "",
    source: "Google Maps",
    notes: p.businessStatus && p.businessStatus !== "OPERATIONAL" ? ("status: " + p.businessStatus) : ""
  };
}

async function searchPlaces(body) {
  const key = String(body.placesKey || "").trim();
  if (!key) return { ok: false, error: "Нет ключа Google Places. Вкладка «Ключи»." };
  const q = String(body.query || "").trim();
  if (!q) return { ok: false, error: "Пустой поисковый запрос." };

  const payload = {
    textQuery: q,
    languageCode: "pl",
    regionCode: "PL",
    pageSize: clampInt(body.limit, 1, 20, 20)
  };
  if (body.pageToken) payload.pageToken = String(body.pageToken);

  let r;
  try {
    r = await fetchWithTimeout("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": [
          "places.id", "places.displayName", "places.formattedAddress",
          "places.websiteUri", "places.nationalPhoneNumber",
          "places.primaryTypeDisplayName", "places.types", "places.businessStatus",
          "nextPageToken"
        ].join(",")
      },
      body: JSON.stringify(payload)
    }, 20000);
  } catch (e) {
    return { ok: false, error: "Google Places не ответил: " + (e.message || "timeout") };
  }

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    let hint = "";
    if (r.status === 403) hint = " Похоже, в Google Cloud не включён Places API (New) или ключ ограничен.";
    if (r.status === 400) hint = " Проверьте ключ и биллинг в Google Cloud.";
    return { ok: false, error: "Google Places ошибка " + r.status + "." + hint + " " + t.slice(0, 200) };
  }
  const data = await r.json().catch(() => ({}));
  const leads = (data.places || []).map(mapPlace).filter((l) => l.name);
  return { ok: true, leads, nextPageToken: data.nextPageToken || "", total: leads.length, hasMore: !!data.nextPageToken };
}

/* ---------------- OpenStreetMap Overpass (без ключей) ---------------- */

function overpassQuery(keyword, areaName) {
  const kw = String(keyword || "").replace(/[\\"]/g, "").slice(0, 60);
  const area = String(areaName || "").replace(/[\\"]/g, "").slice(0, 60);
  const scope = area
    ? 'area["name"="' + area + '"]["boundary"="administrative"]->.a;'
    : 'area["ISO3166-1"="PL"]["admin_level"="2"]->.a;';
  return [
    "[out:json][timeout:40];",
    scope,
    "(",
    '  nwr["name"~"' + kw + '",i]["website"](area.a);',
    '  nwr["name"~"' + kw + '",i]["contact:website"](area.a);',
    '  nwr["name"~"' + kw + '",i]["shop"](area.a);',
    '  nwr["name"~"' + kw + '",i]["office"="company"](area.a);',
    ");",
    "out center tags 120;"
  ].join("\n");
}

function mapOsm(el) {
  const t = el.tags || {};
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const cityLine = [t["addr:postcode"], t["addr:city"]].filter(Boolean).join(" ");
  return {
    name: t.name || t.operator || "",
    nip: "",
    city: t["addr:city"] || "",
    address: [street, cityLine].filter(Boolean).join(", "),
    industry: [t.shop, t.craft, t.industrial, t.office].filter(Boolean).join(", "),
    website: toUrl(t.website || t["contact:website"] || ""),
    contact_person: "",
    email: t.email || t["contact:email"] || "",
    phone: t.phone || t["contact:phone"] || "",
    source: "OpenStreetMap",
    notes: ""
  };
}

// Nominatim — второй бесплатный вход в OpenStreetMap.
// Работает, когда Overpass отвечает 429 на адреса дата-центров.
function mapNominatim(p) {
  const ex = p.extratags || {};
  const ad = p.address || {};
  const city = ad.city || ad.town || ad.village || ad.municipality || "";
  const street = [ad.road, ad.house_number].filter(Boolean).join(" ");
  const zipCity = [ad.postcode, city].filter(Boolean).join(" ");
  return {
    name: p.name || String(p.display_name || "").split(",")[0].trim(),
    nip: "",
    city,
    address: [street, zipCity].filter(Boolean).join(", "),
    industry: [p.type, p.category, ex.shop, ex.office, ex.craft].filter(Boolean).join(", "),
    website: toUrl(ex.website || ex["contact:website"] || ex.url || ""),
    contact_person: "",
    email: ex.email || ex["contact:email"] || "",
    phone: ex.phone || ex["contact:phone"] || "",
    source: "OpenStreetMap",
    notes: ""
  };
}

async function searchNominatim(body) {
  const kw = String(body.query || "").trim();
  if (!kw) return { ok: false, error: "Пустой запрос для OpenStreetMap." };
  const area = String(body.areaName || "").trim();
  const q = kw + ", " + (area || "Polska");
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1" +
              "&extratags=1&countrycodes=pl&limit=" + clampInt(body.limit, 1, 40, 25) +
              "&q=" + encodeURIComponent(q);
  let r;
  try {
    r = await fetchWithTimeout(url, {
      headers: {
        "Accept": "application/json",
        "User-Agent": "SilvoTechLeadFinder/1.0 (+https://silvotech.eu)",
        "Accept-Language": "pl,en"
      }
    }, 15000);
  } catch (e) {
    return { ok: false, error: "Nominatim не ответил: " + ((e && e.message) || "timeout") };
  }
  if (!r.ok) return { ok: false, error: "Nominatim ошибка " + r.status + "." };
  const data = await r.json().catch(() => null);
  if (!Array.isArray(data)) return { ok: false, error: "Nominatim вернул не JSON." };
  const leads = data.map(mapNominatim).filter((l) => l.name);
  return { ok: true, leads, total: leads.length, hasMore: false };
}

async function searchOverpass(body) {
  const kw = String(body.query || "").trim();
  if (!kw) return { ok: false, error: "Пустой запрос для OpenStreetMap." };
  const q = overpassQuery(kw, body.areaName);
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.osm.ch/api/interpreter",
    "https://overpass.osm.jp/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
  ];
  let lastErr = "";
  for (const ep of endpoints) {
    try {
      const r = await fetchWithTimeout(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(q)
      }, 25000);
      if (!r.ok) { lastErr = "HTTP " + r.status; continue; }
      const data = await r.json().catch(() => null);
      if (!data) { lastErr = "не JSON"; continue; }
      const leads = (data.elements || []).map(mapOsm).filter((l) => l.name);
      return { ok: true, leads, total: leads.length, hasMore: false };
    } catch (e) {
      lastErr = e.message || "timeout";
    }
  }
  // Все зеркала Overpass отказали — пробуем Nominatim.
  const nomi = await searchNominatim(body);
  if (nomi.ok && nomi.leads.length) {
    return { ok: true, leads: nomi.leads, total: nomi.leads.length, hasMore: false,
             engine: "Nominatim (Overpass занят: " + lastErr + ")" };
  }
  return { ok: false, error: "OpenStreetMap не отдал данные. Overpass: " + lastErr +
           ". Nominatim: " + (nomi.error || "пусто") + "." };
}

/* ---------------- Роутер ---------------- */

export default async function handler(req, res) {
  if (req.method !== "POST") return jsonResponse(res, 405, { ok: false, error: "Нужен POST" });
  let body;
  try { body = await readBody(req); } catch { return jsonResponse(res, 400, { ok: false, error: "Плохой JSON" }); }

  const source = String(body.source || "").toLowerCase();
  try {
    let out;
    if (source === "ceidg") out = await searchCeidg(body);
    else if (source === "places") out = await searchPlaces(body);
    else if (source === "overpass") out = await searchOverpass(body);
    else if (source === "web") out = await searchWeb(body);
    else if (source === "listing") out = await searchListing(body);
    else if (source === "text") out = await searchText(body);
    else if (source === "nominatim") out = await searchNominatim(body);
    else return jsonResponse(res, 400, { ok: false, error: "Неизвестный источник: " + source });
    return jsonResponse(res, 200, out);
  } catch (e) {
    return jsonResponse(res, 200, { ok: false, error: "Сбой поиска: " + (e && e.message ? e.message : String(e)) });
  }
}

export const __test = { mapCeidg, mapPlace, mapOsm, mapNominatim, overpassQuery, ceidgAddress, ceidgPkdText, pick, mapOpen };
