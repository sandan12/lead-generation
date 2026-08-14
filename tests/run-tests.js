// Автотесты SilvoTech Lead Finder. Запуск: node tests/run-tests.js
import * as C from "../api/_lib/core.js";
import * as O from "../api/_lib/open.js";
import * as S from "../api/_lib/serp.js";
import * as APP from "../assets/app.js";
import searchHandler, { __test as ST } from "../api/search.js";
import enrichHandler from "../api/enrich.js";
import classifyHandler, { applyHardRules } from "../api/classify.js";

let pass = 0; const fails = [];
function t(name, fn) { try { fn(); pass++; } catch (e) { fails.push(name + "\n      " + e.message); } }
async function ta(name, fn) { try { await fn(); pass++; } catch (e) { fails.push(name + "\n      " + e.message); } }
function ok(v, m) { if (!v) throw new Error(m || "ожидалось true"); }
function eq(a, b, m) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((m ? m + ": " : "") + "ожидалось " + sb + ", получено " + sa);
}

/* ---------- моки HTTP ---------- */
const realFetch = globalThis.fetch;
function mockFetch(fn) { globalThis.fetch = fn; }
function restoreFetch() { globalThis.fetch = realFetch; }
function resp(body, opts = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: opts.status ? opts.status < 400 : true,
    status: opts.status || 200,
    url: opts.url || "https://mock.local/",
    headers: { get: (k) => (k.toLowerCase() === "content-type" ? (opts.ct || "application/json") : null) },
    json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    text: async () => text,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer
  };
}
function mockRes() {
  const r = { statusCode: 0, headers: {}, payload: null };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = (s) => { r.payload = JSON.parse(s); };
  return r;
}
const mockReq = (body, method = "POST") => ({ method, body });

/* ============ 1. NIP ============ */
t("NIP: реальные корректные проходят", () => {
  for (const n of ["5214027648", "6112191540", "5040002752", "8943092497", "6461003011"]) {
    ok(C.isValidNip(n), "должен быть валиден: " + n);
  }
});
t("NIP: битая контрольная сумма отбрасывается", () => {
  for (const n of ["5214027649", "1111111111", "123", "", "12345678901"]) {
    ok(!C.isValidNip(n), "не должен быть валиден: " + n);
  }
});
t("NIP: форматы с дефисами", () => {
  ok(C.isValidNip("611-219-15-40"));
  ok(C.isValidNip("521 402 76 48"));
});

/* ============ 2. Экстракторы ============ */
t("extractEmails: чистит мусор и приоритизирует продажи", () => {
  const got = C.extractEmails("foo@sentry.io logo@example.com jan@ticon.pl biuro@ticon.pl x@w3.org");
  eq(got[0], "biuro@ticon.pl", "ролевой адрес вперёд");
  ok(!got.some((e) => e.includes("sentry")), "sentry должен быть отфильтрован");
  ok(!got.some((e) => e.includes("w3.org")), "w3.org должен быть отфильтрован");
});
t("extractPhones: нормализует польские номера", () => {
  const got = C.extractPhones("tel. +48 75 615 20 30, kom. 534 693 566");
  ok(got.includes("+48 756 152 030"), "стационарный: " + JSON.stringify(got));
  ok(got.includes("+48 534 693 566"), "мобильный: " + JSON.stringify(got));
});
t("extractPhones: отбрасывает мусор", () => {
  eq(C.extractPhones("000000000 111111111 12345"), []);
});
t("extractNips: берёт только валидные", () => {
  eq(C.extractNips("NIP: 611-219-15-40"), ["6112191540"]);
  eq(C.extractNips("NIP 5214027649"), []);
});
t("extractRegon", () => {
  eq(C.extractRegon("REGON: 525821420"), "525821420");
});
t("extractContactPerson: по должности", () => {
  const got = C.extractContactPerson("Kierownik sprzedazy Anna Nowak, tel...");
  ok(got.includes("Nowak"), "получено: " + got);
});

/* ============ 3. HTML ============ */
const FIX = [
  "<!DOCTYPE html><html><head><title>Hurtownia Wezy TEST</title>",
  '<meta name="description" content="Weze przemyslowe, zlaczki, opaski">',
  "</head><body>",
  '<a href="/kontakt">Kontakt</a><a href="/oferta">Oferta</a><a href="https://obcy.pl/kontakt">X</a>',
  "<p>NIP: 611-219-15-40</p><p>REGON: 123456789</p>",
  "<p>biuro@intertech.info.pl</p><p>tel. +48 75 615 20 30</p>",
  "<script>var x=1;</script><style>.a{color:red}</style>",
  "</body></html>"
].join("");

t("htmlToText: вырезает script и style", () => {
  const txt = C.htmlToText(FIX);
  ok(!txt.includes("var x=1"), "script не вырезан");
  ok(!txt.includes("color:red"), "style не вырезан");
  ok(txt.includes("biuro@intertech.info.pl"), "почта потеряна");
});
t("extractTitle / extractMetaDescription", () => {
  eq(C.extractTitle(FIX), "Hurtownia Wezy TEST");
  eq(C.extractMetaDescription(FIX), "Weze przemyslowe, zlaczki, opaski");
});
t("findInternalLinks: только свой домен", () => {
  const links = C.findInternalLinks(FIX, "https://test.pl/");
  ok(links.some((l) => l.endsWith("/kontakt")), "нет /kontakt");
  ok(links.some((l) => l.endsWith("/oferta")), "нет /oferta");
  ok(!links.some((l) => l.includes("obcy.pl")), "чужой домен просочился");
});
t("decodeEntities", () => {
  eq(C.decodeEntities("A&nbsp;B&amp;C"), "A B&C");
});

/* ============ 4. Нормализация ============ */
t("normalizeDomain", () => {
  eq(C.normalizeDomain("https://WWW.Ticon.PL/sklep?a=1"), "ticon.pl");
  eq(C.normalizeDomain(""), "");
});
t("toUrl", () => {
  eq(C.toUrl("ticon.pl"), "https://ticon.pl");
  eq(C.toUrl("http://ticon.pl"), "http://ticon.pl");
});
t("normalizeCompanyName: срезает правовую форму", () => {
  eq(C.normalizeCompanyName("TOBI Polska sp. z o.o."), "tobi polska");
  eq(C.normalizeCompanyName("KONTAKT S.A."), "kontakt");
});

/* ============ 5. CSV ============ */
t("toCsv: BOM, точка с запятой, CRLF, точные колонки", () => {
  const csv = C.toCsv([{ name: "A", city: "Warszawa" }], C.CSV_COLUMNS, ";");
  ok(csv.startsWith("\ufeff"), "нет BOM");
  const head = csv.replace(/^\ufeff/, "").split("\r\n")[0];
  eq(head, "name;nip;city;address;industry;website;contact_person;email;phone;source;notes");
});
t("CSV: экранирование кавычек и разделителя", () => {
  eq(C.csvEscape('a;b', ";"), '"a;b"');
  eq(C.csvEscape('say "hi"', ";"), '"say ""hi"""');
  eq(C.csvEscape("plain", ";"), "plain");
});
t("CSV: round-trip сохраняет данные", () => {
  const rows = [
    { name: "Firma; z średniki", nip: "6112191540", city: "Piła", address: "", industry: "",
      website: "https://a.pl", contact_person: "", email: "a@a.pl", phone: "", source: "CEIDG",
      notes: 'cytat "test"' }
  ];
  const back = C.parseCsv(C.toCsv(rows, C.CSV_COLUMNS, ";")).rows;
  eq(back.length, 1);
  eq(back[0].name, "Firma; z średniki");
  eq(back[0].notes, 'cytat "test"');
  eq(back[0].nip, "6112191540");
});
t("parseCsv: автоопределение разделителя и BOM", () => {
  eq(C.parseCsv("\ufeffa,b\r\n1,2").rows[0], { a: "1", b: "2" });
  eq(C.parseCsv("a;b\r\n1;2").rows[0], { a: "1", b: "2" });
});

/* ============ 6. Дедупликация ============ */
t("dedupeKey: NIP важнее домена", () => {
  eq(C.dedupeKey({ nip: "6112191540", website: "x.pl" }), "nip:6112191540");
  eq(C.dedupeKey({ website: "https://www.X.pl/a" }), "dom:x.pl");
});
t("dedupeLeads: склеивает по домену и дополняет поля", () => {
  const out = C.dedupeLeads([
    { name: "A", website: "https://a.pl", email: "a@a.pl", source: "CEIDG" },
    { name: "A", website: "http://www.a.pl/kontakt", phone: "+48 111 222 333", source: "Google Maps" }
  ]);
  eq(out.length, 1, "дубли не склеились");
  eq(out[0].email, "a@a.pl");
  eq(out[0].phone, "+48 111 222 333");
  ok(out[0].source.includes("CEIDG") && out[0].source.includes("Google Maps"), "источники: " + out[0].source);
});
t("dedupeLeads: разные компании не склеиваются", () => {
  eq(C.dedupeLeads([
    { name: "A", website: "https://a.pl" },
    { name: "B", website: "https://b.pl" }
  ]).length, 2);
});

/* ============ 7. Классификатор по правилам ============ */
const case_ = (text, name) => C.classifyByRules({ name: name || "Firma", text });

t("Правила → A2: продаёт шланги, пищевого силикона нет", () => {
  const r = case_("Hurtownia wezy przemyslowych. Oferta: weze, zlaczki, opaski. Sklep internetowy, sprzedaz hurtowa i detaliczna.");
  eq(r.tier, "A2", r.dlaczego);
});
t("Правила → A1: уже есть пищевой силикон", () => {
  const r = case_("Hurtownia. Oferta: weze silikonowe spozywcze do kontaktu z zywnoscia, atest PZH, zlaczki. Sklep internetowy.");
  eq(r.tier, "A1", r.dlaczego);
});
t("Правила → X: ф��рма и медицина", () => {
  const r = case_("Dystrybucja wyrobow medycznych, sprzet laboratoryjny dla szpitali, ISO 13485.");
  eq(r.tier, "X", r.dlaczego);
});
t("Правила → X: производитель силиконовых шлангов", () => {
  const r = case_("Producent wezy silikonowych. Produkcja wezy spozywczych, wytlaczanie silikonu, wulkanizacja.");
  eq(r.tier, "X", r.dlaczego);
});
t("Правила → A2: производит ДРУГИЕ шланги, но держит магазин (кейс RONDO 2)", () => {
  const r = case_("Producent wezy wentylacyjnych. Sklep internetowy i hurtownia. Oferta: weze, zlaczki, opaski, przewody.");
  eq(r.tier, "A2", "не должен попасть в X: " + r.dlaczego);
});
t("Правила → D: завод и конечный потребитель", () => {
  const r = case_("Produkcja napojow i rozlew. Nasza mleczarnia posiada nowoczesne linie produkcyjne.");
  eq(r.tier, "D", r.dlaczego);
});
t("Правила → C: смежный канал", () => {
  const r = case_("Hurtownia wyposazenia dla gastronomii. Sklep: czesci zamienne, serwis maszyn, uszczelnienia.");
  eq(r.tier, "C", r.dlaczego);
});
t("Правила → B: данных почти нет", () => {
  const r = C.classifyByRules({ name: "ABC" });
  eq(r.tier, "B", r.dlaczego);
  ok(r.confidence <= 30, "уверенность должна быть низкой");
});
t("Классификатор всегда возвращает полный объект", () => {
  const r = case_("cokolwiek tekst o firmie handlowej ktory jest wystarczajaco dlugi");
  ok(C.TIERS[r.tier], "невалидный tier: " + r.tier);
  ok(typeof r.dlaczego === "string" && r.dlaczego.length > 0, "нет обоснования");
  ok(typeof r.nastepny_krok === "string" && r.nastepny_krok.length > 0, "нет следующего шага");
});

/* ============ 8. Ответы ИИ ============ */
t("parseAiJson: markdown-обёртка и хвостовая запятая", () => {
  eq(C.parseAiJson('```json\n{"tier":"A2"}\n```').tier, "A2");
  eq(C.parseAiJson('Вот ответ: {"tier":"B",}').tier, "B");
  eq(C.parseAiJson("мусор без json"), null);
});
t("sanitizeAiResult: чинит tier и зажимает confidence", () => {
  const r = C.sanitizeAiResult({ tier: "tier a2", confidence: 999, dlaczego: "x", nastepny_krok: "y" });
  eq(r.tier, "A2");
  eq(r.confidence, 100);
  eq(r.engine, "ai");
});
t("sanitizeAiResult: мусор отвергается", () => {
  eq(C.sanitizeAiResult({ tier: "Z" }), null);
  eq(C.sanitizeAiResult(null), null);
});
t("buildAiRequest: openai-стиль", () => {
  const { url, init } = C.buildAiRequest("groq", "", "KEY123", "sys", "usr");
  ok(url.includes("api.groq.com"), url);
  eq(init.headers.Authorization, "Bearer KEY123");
  const b = JSON.parse(init.body);
  eq(b.model, "llama-3.3-70b-versatile");
  eq(b.messages.length, 2);
});
t("buildAiRequest: gemini-стиль кладёт ключ в URL", () => {
  const { url, init } = C.buildAiRequest("gemini", "", "KEY123", "sys", "usr");
  ok(url.includes("gemini-2.0-flash:generateContent?key=KEY123"), url);
  ok(!init.headers.Authorization, "gemini не должен слать Authorization");
  eq(JSON.parse(init.body).contents[0].parts[0].text, "usr");
});
t("buildAiRequest: custom берёт свой URL", () => {
  const { url } = C.buildAiRequest("custom", "m", "K", "s", "u", "https://my.server/v1/chat/completions");
  eq(url, "https://my.server/v1/chat/completions");
});
t("readAiResponse: оба формата", () => {
  eq(C.readAiResponse("groq", { choices: [{ message: { content: "hi" } }] }), "hi");
  eq(C.readAiResponse("gemini", { candidates: [{ content: { parts: [{ text: "hi" }] } }] }), "hi");
  eq(C.readAiResponse("groq", {}), "");
});
t("applyHardRules: фарма принудительно в X", () => {
  eq(applyHardRules({ tier: "A1", is_pharma: true, dlaczego: "" }).tier, "X");
});
t("applyHardRules: производитель пищевого силикона в X", () => {
  eq(applyHardRules({ tier: "A1", is_hose_manufacturer: true, has_food_silicone: true }).tier, "X");
});
t("applyHardRules: производитель БЕЗ пищевого силикона остаётся", () => {
  eq(applyHardRules({ tier: "A2", is_hose_manufacturer: true, has_food_silicone: false }).tier, "A2");
});

/* ============ 9. Мапперы источников ============ */
t("mapCeidg: собирает адрес, владельца и сайт", () => {
  const l = ST.mapCeidg({
    nazwa: "TEST HURTOWNIA", nip: "6112191540",
    adresDzialalnosci: { ulica: "Testowa", budynek: "5", miasto: "Warszawa", kod: "00-001" },
    wlasciciel: { imie: "Jan", nazwisko: "Kowalski" },
    www: "test-hurtownia.pl", pkd: ["4674Z"]
  });
  eq(l.name, "TEST HURTOWNIA");
  eq(l.nip, "6112191540");
  eq(l.city, "Warszawa");
  eq(l.address, "Testowa 5, 00-001 Warszawa");
  eq(l.website, "https://test-hurtownia.pl");
  eq(l.contact_person, "Jan Kowalski");
  eq(l.source, "CEIDG");
});
t("mapPlace: вытаскивает город из адреса", () => {
  const l = ST.mapPlace({
    displayName: { text: "TICON" },
    formattedAddress: "ul. Test 1, 61-001 Poznan, Polska",
    websiteUri: "https://ticon.pl", nationalPhoneNumber: "61 818 72 34"
  });
  eq(l.name, "TICON");
  eq(l.city, "Poznan");
  eq(l.source, "Google Maps");
});
t("mapOsm: читает теги", () => {
  const l = ST.mapOsm({ tags: {
    name: "HYDRON", website: "https://hydron.com.pl",
    "addr:city": "Pila", "addr:street": "Wysoka", "addr:housenumber": "3", shop: "trade"
  } });
  eq(l.name, "HYDRON");
  eq(l.city, "Pila");
  eq(l.address, "Wysoka 3, Pila");
  eq(l.source, "OpenStreetMap");
});
t("overpassQuery: экранирует кавычки", () => {
  const q = ST.overpassQuery('we"z', 'War"szawa');
  ok(!q.includes('we"z'), "кавычка не экранирована");
  ok(q.includes("[out:json]"), "нет заголовка Overpass");
});

/* ============ 10. Эндпоинты на моках ============ */
await ta("/api/search: без токена CEIDG — понятная ошибка", async () => {
  const res = mockRes();
  await searchHandler(mockReq({ source: "ceidg", pkd: "4674Z" }), res);
  eq(res.payload.ok, false);
  ok(res.payload.error.includes("токен"), res.payload.error);
});
await ta("/api/search: неизвестный источник → 400", async () => {
  const res = mockRes();
  await searchHandler(mockReq({ source: "что-то" }), res);
  eq(res.statusCode, 400);
});
await ta("/api/search: GET отклоняется", async () => {
  const res = mockRes();
  await searchHandler(mockReq({}, "GET"), res);
  eq(res.statusCode, 405);
});
await ta("/api/search: CEIDG на моке возвращает лиды", async () => {
  mockFetch(async () => resp({ firmy: [{
    nazwa: "HURT TEST", nip: "6112191540",
    adresDzialalnosci: { miasto: "Warszawa", ulica: "Prosta", budynek: "1" },
    www: "hurt-test.pl", pkd: ["4674Z"]
  }], count: 1 }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "ceidg", pkd: "4674Z", ceidgToken: "T" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads.length, 1);
    eq(res.payload.leads[0].name, "HURT TEST");
  } finally { restoreFetch(); }
});
await ta("/api/search: Places на моке", async () => {
  mockFetch(async () => resp({ places: [{
    displayName: { text: "SKLEP TECHNICZNY" },
    formattedAddress: "ul. A 1, 00-001 Warszawa, Polska",
    websiteUri: "https://sklep.pl"
  }] }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "places", query: "hurtownia", placesKey: "K" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads[0].name, "SKLEP TECHNICZNY");
  } finally { restoreFetch(); }
});
await ta("/api/search: Places 403 → подсказка про Places API (New)", async () => {
  mockFetch(async () => resp("forbidden", { status: 403, ct: "text/plain" }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "places", query: "x", placesKey: "K" }), res);
    eq(res.payload.ok, false);
    ok(res.payload.error.includes("Places API"), res.payload.error);
  } finally { restoreFetch(); }
});
await ta("/api/search: Overpass падает на запасной сервер", async () => {
  let calls = 0;
  mockFetch(async () => {
    calls++;
    if (calls === 1) throw new Error("timeout");
    return resp({ elements: [{ tags: { name: "OSM FIRMA", website: "https://osm.pl" } }] });
  });
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "overpass", query: "wez" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads[0].name, "OSM FIRMA");
    eq(calls, 2, "должен быть ретрай на второй сервер");
  } finally { restoreFetch(); }
});

await ta("/api/enrich: читает сайт и собирает контакты", async () => {
  mockFetch(async (url) => resp(FIX, { ct: "text/html", url: String(url) }));
  try {
    const res = mockRes();
    await enrichHandler(mockReq({ items: [{ website: "https://test.pl" }] }), res);
    const r = res.payload.results[0];
    eq(r.ok, true, r.error);
    eq(r.title, "Hurtownia Wezy TEST");
    eq(r.emails[0], "biuro@intertech.info.pl");
    eq(r.nips[0], "6112191540");
    ok(r.phones.length > 0, "телефон не найден");
    ok(r.pagesRead.length >= 2, "не зашёл на страницу контактов");
  } finally { restoreFetch(); }
});
await ta("/api/enrich: мёртвый сайт не роняет пачку", async () => {
  mockFetch(async () => { throw new Error("ECONNREFUSED"); });
  try {
    const res = mockRes();
    await enrichHandler(mockReq({ items: [{ website: "https://dead.pl" }] }), res);
    eq(res.payload.ok, true);
    eq(res.payload.results[0].ok, false);
    ok(res.payload.results[0].error.length > 0);
  } finally { restoreFetch(); }
});

await ta("/api/classify: без ключа работает по правилам", async () => {
  const res = mockRes();
  await classifyHandler(mockReq({
    lead: { name: "H", text: "Hurtownia wezy przemyslowych. Sklep internetowy, oferta: weze, zlaczki, opaski." },
    ai: { enabled: false }
  }), res);
  eq(res.payload.engine, "rules");
  eq(res.payload.result.tier, "A2");
});
await ta("/api/classify: с ИИ на моке", async () => {
  mockFetch(async () => resp({ choices: [{ message: { content:
    '{"tier":"A2","confidence":90,"industry":"Hurtownia techniczna","dlaczego":"Sprzedaje weze","nastepny_krok":"Zadzwonic","sells_hoses":true,"has_food_silicone":false,"is_hose_manufacturer":false,"is_pharma":false}'
  } }] }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({
      lead: { name: "H", text: "Hurtownia wezy" },
      ai: { enabled: true, provider: "groq", apiKey: "K" }
    }), res);
    eq(res.payload.engine, "ai");
    eq(res.payload.result.tier, "A2");
    eq(res.payload.result.confidence, 90);
  } finally { restoreFetch(); }
});
await ta("/api/classify: ИИ говорит A1 + фарма → жёсткое правило даёт X", async () => {
  mockFetch(async () => resp({ choices: [{ message: { content:
    '{"tier":"A1","confidence":80,"dlaczego":"Sprzedaje weze medyczne","nastepny_krok":"x","is_pharma":true}'
  } }] }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({ lead: { name: "MED" }, ai: { enabled: true, provider: "groq", apiKey: "K" } }), res);
    eq(res.payload.result.tier, "X");
  } finally { restoreFetch(); }
});
await ta("/api/classify: ИИ упал → падаем на правила, лид не теряется", async () => {
  mockFetch(async () => resp("rate limited", { status: 429, ct: "text/plain" }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({
      lead: { name: "H", text: "Hurtownia wezy przemyslowych. Sklep internetowy, oferta: weze, zlaczki, opaski." },
      ai: { enabled: true, provider: "groq", apiKey: "K" }
    }), res);
    eq(res.payload.ok, true);
    eq(res.payload.engine, "rules");
    eq(res.payload.result.tier, "A2");
    ok(res.payload.warning.includes("429"), res.payload.warning);
    ok(res.payload.result.dlaczego.includes("ИИ недоступен"), "нет честной пометки");
  } finally { restoreFetch(); }
});

/* ============ 11. Синхрон констант сервер ↔ браузер ============ */
t("Колонки CSV совпадают с форматом CRM пользователя", () => {
  eq(C.CSV_COLUMNS, ["name", "nip", "city", "address", "industry", "website",
    "contact_person", "email", "phone", "source", "notes"]);
  eq(APP.CSV_COLUMNS, C.CSV_COLUMNS, "браузер расходится с сервером");
});
t("PKD-пресеты синхронны", () => {
  eq(APP.PKD_PRESETS.map((p) => p.code), C.PKD_PRESETS.map((p) => p.code));
  eq(APP.PKD_PRESETS.map((p) => p.dotted), C.PKD_PRESETS.map((p) => p.dotted));
  eq(APP.PKD_PRESETS.map((p) => !!p.core), C.PKD_PRESETS.map((p) => !!p.core));
});
t("Поисковые запросы синхронны", () => eq(APP.QUERY_PRESETS, C.QUERY_PRESETS));
t("Воеводства синхронны", () => {
  eq(APP.VOIVODESHIPS.map((v) => v.slug), C.VOIVODESHIPS.map((v) => v.slug));
  eq(APP.VOIVODESHIPS.map((v) => v.city), C.VOIVODESHIPS.map((v) => v.city));
  eq(APP.VOIVODESHIPS.length, 16);
});
t("Список провайдеров ИИ синхронен", () => {
  eq(Object.keys(APP.AI_PROVIDERS), Object.keys(C.AI_PROVIDERS));
  for (const k of Object.keys(C.AI_PROVIDERS)) {
    eq(APP.AI_PROVIDERS[k].model, C.AI_PROVIDERS[k].defaultModel, "модель " + k);
  }
});
t("Функции браузера ведут себя как серверные", () => {
  for (const n of ["5214027648", "6112191540", "5214027649", "111"]) {
    eq(APP.isValidNip(n), C.isValidNip(n), "isValidNip " + n);
  }
  eq(APP.normalizeDomain("https://WWW.A.pl/x"), C.normalizeDomain("https://WWW.A.pl/x"));
  eq(APP.dedupeKey({ website: "https://a.pl" }), C.dedupeKey({ website: "https://a.pl" }));
});

/* ============ 12. Экспорт в CRM ============ */
t("buildCrmRows: только нужные тиры и ровно 11 колонок", () => {
  const leads = [
    { name: "A2", tier: "A2", confidence: 88, dlaczego: "powod", nastepny_krok: "krok" },
    { name: "B", tier: "B", confidence: 50 },
    { name: "X", tier: "X", confidence: 90 }
  ];
  const ab = APP.buildCrmRows(leads, "AB");
  eq(ab.length, 2, "режим AB должен отсеять X");
  eq(Object.keys(ab[0]), C.CSV_COLUMNS, "лишние колонки сломают импорт в CRM");
  ok(ab[0].notes.includes("TIER A2"), "тир потерян в notes: " + ab[0].notes);
  ok(ab[0].notes.includes("powod"), "обоснование потеряно");
  eq(APP.buildCrmRows(leads, "A").length, 1, "режим A");
  eq(APP.buildCrmRows(leads, "ALL").length, 3, "режим ALL");
});
t("Экспорт переживает польские буквы и разделители", () => {
  const rows = APP.buildCrmRows([{ name: "Węże i złącza; sp. z o.o.", tier: "A2", dlaczego: "a" }], "AB");
  const back = C.parseCsv(APP.toCsv(rows, C.CSV_COLUMNS, ";")).rows[0];
  eq(back.name, "Węże i złącza; sp. z o.o.");
});

/* ---------- 13. Бесключевые источники: веб-поиск ---------- */

const DDG_HTML = [
  '<div class="result results_links">',
  '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fhydron.com.pl%2F&amp;rut=x">Hydron — hurtownia w\u0119\u017cy | Sklep</a>',
  '<a class="result__snippet">W\u0119\u017ce przemys\u0142owe, z\u0142\u0105czki, opaski. Sprzeda\u017c hurtowa.</a>',
  "</div>",
  '<div class="result results_links">',
  '<a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.facebook.com%2Fpage" class="result__a">Facebook</a>',
  '<a class="result__snippet">Profil spo\u0142eczno\u015bciowy</a>',
  "</div>"
].join("\n");

const DDG_LITE = [
  "<table><tr>",
  '<td><a href="https://wezetobi.pl/" class="result-link">TOBI Polska - w\u0119\u017ce</a></td>',
  "</tr><tr>",
  '<td class="result-snippet">Dystrybutor w\u0119\u017cy silikonowych</td>',
  "</tr></table>"
].join("\n");

t("ddgDecode: раскручивает редирект поисковика", () => {
  eq(O.ddgDecode("//duckduckgo.com/l/?uddg=https%3A%2F%2Fhydron.com.pl%2F&rut=x"), "https://hydron.com.pl/");
  eq(O.ddgDecode("https://ticon.pl/oferta#tab"), "https://ticon.pl/oferta");
  eq(O.ddgDecode("/relative/path"), "", "относительные ссылки не лиды");
});

t("parseDdgHtml: читает полную версию выдачи с любым порядком атрибутов", () => {
  const r = O.parseDdgHtml(DDG_HTML);
  eq(r.length, 2, "оба результата должны распарситься, второй с href перед class");
  eq(r[0].domain, "hydron.com.pl");
  ok(r[0].snippet.includes("z\u0142\u0105czki"), "сниппет потерян: " + r[0].snippet);
  ok(!r[0].title.includes("|"), "маркетинговый хвост не отрезан: " + r[0].title);
});

t("parseDdgHtml: читает lite-версию", () => {
  const r = O.parseDdgHtml(DDG_LITE);
  eq(r.length, 1);
  eq(r[0].domain, "wezetobi.pl");
  ok(r[0].snippet.includes("Dystrybutor"), "сниппет lite потерян");
});

t("isSkippedHost: соцсети, маркетплейсы и госсайты не лиды", () => {
  ok(O.isSkippedHost("https://www.facebook.com/firma"));
  ok(O.isSkippedHost("https://allegro.pl/oferta/waz"));
  ok(O.isSkippedHost("https://dane.biznes.gov.pl/x"));
  ok(!O.isSkippedHost("https://hydron.com.pl/"), "реальная фирма не должна отбрасываться");
  ok(O.isDirectoryHost("https://panoramafirm.pl/x"), "каталог фирм — не лид");
});

await ta("webSearch: отдаёт только компании без соцсетей", async () => {
  mockFetch(async () => resp(DDG_HTML, { ct: "text/html" }));
  const out = await O.webSearch("hurtownia w\u0119\u017cy", { limit: 10 });
  restoreFetch();
  ok(out.ok, "поиск должен был ответить: " + out.error);
  eq(out.results.length, 1, "Facebook должен быть отфильтрован");
  eq(out.results[0].domain, "hydron.com.pl");
});

await ta("webSearch: капча и отказ не ломают конвейер", async () => {
  mockFetch(async () => resp("blocked", { status: 429, ct: "text/html" }));
  const out = await O.webSearch("test", { limit: 5 });
  restoreFetch();
  ok(!out.ok, "должен быть честный отказ");
  eq(out.results, [], "при отказе лидов нет");
});

/* ---------- 14. Обход каталогов ---------- */

await ta("crawlListing: вытаскивает внешние сайты и выкидывает мусор", async () => {
  const page = [
    '<a href="/kategoria/inne">Inne kategorie</a>',
    '<a href="https://katalog.example/x">Сам каталог</a>',
    '<a href="https://hydron.com.pl">HYDRON Sp. z o.o.</a>',
    '<a href="https://www.hydron.com.pl/kontakt">Kontakt</a>',
    '<a href="https://wezetobi.pl">TOBI Polska</a>',
    '<a href="https://www.facebook.com/katalog">Facebook</a>',
    '<a href="https://panoramafirm.pl/firma/1">Panorama</a>'
  ].join("\n");
  mockFetch(async () => resp(page, { ct: "text/html" }));
  const out = await O.crawlListing("https://katalog.example/kategoria/weze", { limit: 50 });
  restoreFetch();
  ok(out.ok, out.error);
  eq(out.results.map((r) => r.domain), ["hydron.com.pl", "wezetobi.pl"],
     "должны остаться только внешние сайты компаний без дублей");
  ok(out.results[0].title.includes("HYDRON"), "название из ссылки потеряно");
});

await ta("crawlListing: 403 объясняется человечески", async () => {
  mockFetch(async () => resp("forbidden", { status: 403, ct: "text/html" }));
  const out = await O.crawlListing("https://aleo.com/pl/szukaj", {});
  restoreFetch();
  ok(!out.ok);
  ok(out.error.includes("ботов"), "нужна понятная подсказка: " + out.error);
});

/* ---------- 15. Официальные реестры без ключей ---------- */

const VAT_BODY = {
  result: {
    subject: {
      name: "HYDRON SP\u00d3\u0141KA Z OGRANICZON\u0104 ODPOWIEDZIALNO\u015aCI\u0104",
      nip: "5214027648",
      statusVat: "Czynny",
      regon: "525821420",
      krs: "123456",
      workingAddress: "ul. Nastrojowa 25, 02-441 Warszawa"
    }
  }
};

const KRS_BODY = {
  odpis: {
    dane: {
      dzial1: { danePodmiotu: { nazwa: "HYDRON SP. Z O.O.", formaPrawna: "SP\u00d3\u0141KA Z O.O." } },
      dzial3: {
        przedmiotDzialalnosci: {
          przedmiotPrzewazajacejDzialalnosci: [
            { opis: "Sprzeda\u017c hurtowa wyrob\u00f3w metalowych", kodDzial: "46", kodKlasa: "74", kodPodklasa: "Z" }
          ],
          przedmiotPozostalejDzialalnosci: [
            { opis: "Sklepy techniczne", kodDzial: "47", kodKlasa: "52", kodPodklasa: "Z" }
          ]
        }
      }
    }
  }
};

function mockRegistries(extraHtml) {
  mockFetch(async (url) => {
    const u = String(url);
    if (u.includes("wl-api.mf.gov.pl")) return resp(VAT_BODY);
    if (u.includes("api-krs.ms.gov.pl")) return resp(KRS_BODY);
    return resp(extraHtml || "<html></html>", { ct: "text/html", url: "https://test.pl/" });
  });
}

await ta("vatLookup: отдаёт юрназвание, город, KRS и статус VAT", async () => {
  mockRegistries();
  const v = await O.vatLookup("521-402-76-48");
  restoreFetch();
  ok(v.ok && v.found, "реестр должен был найти фирму");
  eq(v.vatStatus, "Czynny");
  eq(v.city, "Warszawa", "город не вытащен из адреса");
  eq(v.krs, "123456");
});

await ta("vatLookup: битый NIP отсекается до запроса", async () => {
  let called = false;
  mockFetch(async () => { called = true; return resp({}); });
  const v = await O.vatLookup("1234567890");
  restoreFetch();
  ok(!v.ok, "неверная контрольная сумма должна отклоняться");
  ok(!called, "запрос в реестр не должен был уйти");
});

await ta("krsLookup: собирает коды PKD в формате 46.74.Z", async () => {
  mockRegistries();
  const k = await O.krsLookup("123456");
  restoreFetch();
  ok(k.ok && k.found, "KRS должен был найтись");
  eq(k.krs, "0000123456", "номер KRS должен дополняться нулями до 10 знаков");
  eq(k.pkdCodes, ["46.74.Z", "47.52.Z"]);
  ok(k.pkdText.includes("hurtowa"), "описание PKD потеряно");
});

await ta("officialCheck: цепочка NIP -> VAT -> KRS -> PKD", async () => {
  mockRegistries();
  const o = await O.officialCheck("5214027648");
  restoreFetch();
  ok(o.ok && o.found);
  eq(o.pkdCodes, ["46.74.Z", "47.52.Z"]);
  eq(o.vatStatus, "Czynny");
  ok(o.legalForm.length > 0, "юрформа потеряна");
});

/* ---------- 16. Сопоставление PKD и скоринг ---------- */

t("matchPkd: разделяет ядро, соседей и стоп-коды", () => {
  const m = C.matchPkd(["46.74.Z", "46.90.Z", "22.21.Z", "99.99.Z"]);
  eq(m.coreCount, 1);
  eq(m.extraCount, 1);
  eq(m.blockedCount, 1, "22.21.Z — производство шлангов, должно ловиться");
  eq(C.matchPkd(["4674Z"]).coreCount, 1, "формат без точек тоже должен работать");
  eq(C.matchPkd(null).total, 0, "пустота не должна падать");
});

const STRONG_TEXT = "Hurtownia w\u0119\u017cy przemys\u0142owych. Dystrybutor. Sklep internetowy, koszyk, " +
  "cennik, sprzeda\u017c hurtowa. W\u0119\u017ce, przewody, z\u0142\u0105czki, opaski, szybkoz\u0142\u0105czki. B2B. Magazyn, wysy\u0142ka 24h.";

t("scoreLead: сильный реселлер обгоняет пустышку", () => {
  const strong = C.scoreLead({
    name: "Hurtownia W\u0119\u017cy", text: STRONG_TEXT,
    email: "biuro@test.pl", phone: "+48 22 000 00 00", nip: "5214027648"
  }, null, { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Czynny" });
  const weak = C.scoreLead({ name: "Firma", text: "Strona firmy." });
  ok(strong.score >= 70, "сильный лид должен быть выше 70, получено " + strong.score);
  ok(weak.score < 25, "пустышка должна быть ниже 25, получено " + weak.score);
  ok(strong.score <= 100 && weak.score >= 0, "скор должен жить в 0..100");
});

t("scoreLead: официальный PKD поднимает, производство шлангов опускает", () => {
  const lead = { name: "X", text: STRONG_TEXT, email: "a@b.pl" };
  const bare = C.scoreLead(lead).score;
  const withPkd = C.scoreLead(lead, null, { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Czynny" }).score;
  ok(withPkd > bare, "подтверждённый реестром PKD должен давать плюс: " + bare + " -> " + withPkd);
  const maker = C.scoreLead({ name: "X", email: "a@b.pl",
    text: STRONG_TEXT + " Producent w\u0119\u017cy, produkcja w\u0119\u017cy, wulkanizacja, w\u0142asna produkcja w\u0119\u017cy." }).score;
  ok(maker < bare, "конкурент-производитель должен штрафоваться: " + bare + " -> " + maker);
  const noVat = C.scoreLead(lead, null, { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Zwolniony" }).score;
  ok(noVat < withPkd, "неактивный VAT должен снижать скор");
});

t("applyOfficialRules: реестр перебивает догадки по тексту", () => {
  const up = C.applyOfficialRules({ tier: "B", confidence: 45, dlaczego: "Мало данных." },
    { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Czynny" });
  eq(up.tier, "A2", "официальный оптовый PKD должен поднимать B до A2");
  ok(up.dlaczego.includes("46.74.Z"), "обоснование должно сослаться на реестр");

  const maker = C.applyOfficialRules({ tier: "A2", confidence: 88, dlaczego: "" },
    { found: true, pkdCodes: ["22.21.Z"], vatStatus: "Czynny" });
  eq(maker.tier, "X", "производитель шлангов — конкурент, не лид");

  const pharma = C.applyOfficialRules({ tier: "B", confidence: 50, dlaczego: "" },
    { found: true, pkdCodes: ["46.46.Z"], vatStatus: "Czynny" });
  eq(pharma.tier, "X", "фармоптовик исключён вашим правилом");

  const noVat = C.applyOfficialRules({ tier: "A2", confidence: 80, dlaczego: "" },
    { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Wykre\u015blony" });
  ok(noVat.confidence < 80, "выкресленный из VAT должен снизить уверенность");
  ok(noVat.dlaczego.includes("VAT"), "предупреждение о VAT потеряно");

  const untouched = C.applyOfficialRules({ tier: "A2", confidence: 88 }, null);
  eq(untouched.tier, "A2", "без данных реестра ничего не меняется");
});

t("rankLeads: тир важнее скора, внутри тира сортирует скор", () => {
  const r = C.rankLeads([
    { name: "b-low", tier: "B", score: 90 },
    { name: "a2-low", tier: "A2", score: 40 },
    { name: "a2-high", tier: "A2", score: 85 }
  ]);
  eq(r.map((x) => x.name), ["a2-high", "a2-low", "b-low"]);
  const auto = C.rankLeads([{ name: "z", tier: "A2", text: STRONG_TEXT, email: "a@b.pl" }]);
  ok(typeof auto[0].score === "number", "скор должен считаться автоматически");
});

/* ---------- 17. Новые ветки роутера и сквозной путь ---------- */

await ta("Роутер /api/search: ветка web отдаёт лидов в формате CRM", async () => {
  mockFetch(async () => resp(DDG_HTML, { ct: "text/html" }));
  const res = mockRes();
  await searchHandler(mockReq({ source: "web", query: "hurtownia w\u0119\u017cy Warszawa" }), res);
  restoreFetch();
  ok(res.payload.ok, "ветка web должна работать: " + res.payload.error);
  eq(res.payload.leads.length, 1);
  eq(Object.keys(res.payload.leads[0]).sort(), C.CSV_COLUMNS.slice().sort(),
     "лид из веб-поиска должен иметь ровно колонки CRM");
  eq(res.payload.leads[0].source, "Веб-поиск");
});

await ta("Роутер /api/search: ветка listing требует адрес и отдаёт домены", async () => {
  const res0 = mockRes();
  await searchHandler(mockReq({ source: "listing" }), res0);
  ok(!res0.payload.ok, "без адреса должна быть ошибка");

  mockFetch(async () => resp('<a href="https://gebest.pl">GEBEST</a>', { ct: "text/html" }));
  const res = mockRes();
  await searchHandler(mockReq({ source: "listing", query: "https://katalog.example/lista" }), res);
  restoreFetch();
  ok(res.payload.ok, res.payload.error);
  eq(res.payload.leads[0].website, "https://gebest.pl");
  eq(res.payload.leads[0].source, "Каталог");
});

await ta("/api/enrich: NIP с сайта доводится до официальных PKD", async () => {
  mockRegistries("<html><head><title>Hurtownia W\u0119\u017cy</title></head><body>" +
    "Hurtownia w\u0119\u017cy. NIP: 5214027648. biuro@test.pl tel. 22 000 00 00</body></html>");
  const res = mockRes();
  await enrichHandler(mockReq({ website: "https://test.pl" }), res);
  restoreFetch();
  const r = res.payload.results[0];
  ok(r.ok, "обогащение должно было пройти: " + r.error);
  ok(r.official && r.official.found, "реестр не подхватился");
  eq(r.official.pkdCodes, ["46.74.Z", "47.52.Z"]);
});

await ta("/api/enrich: без сайта, но с NIP — данные всё равно берутся из реестров", async () => {
  mockRegistries();
  const res = mockRes();
  await enrichHandler(mockReq({ website: "", nip: "5214027648" }), res);
  restoreFetch();
  const r = res.payload.results[0];
  ok(r.official && r.official.found, "без сайта реестр всё равно должен работать");
  eq(r.official.city, "Warszawa");
});

await ta("/api/classify без ИИ: возвращает скор и учитывает реестр", async () => {
  const res = mockRes();
  await classifyHandler(mockReq({
    lead: {
      name: "Firma", text: "Sklep techniczny, oferta, asortyment.", email: "a@b.pl", nip: "5214027648",
      official: { found: true, pkdCodes: ["46.74.Z"], vatStatus: "Czynny" }
    },
    ai: { enabled: false }
  }), res);
  ok(res.payload.ok, "классификация без ИИ обязана работать");
  eq(res.payload.engine, "rules");
  ok(typeof res.payload.result.score === "number", "скор должен возвращаться всегда");
  ok(Array.isArray(res.payload.result.scoreParts) && res.payload.result.scoreParts.length > 0,
     "расшифровка скора нужна для прозрачности");
  eq(res.payload.result.tier, "A2", "официальный PKD должен был поднять тир");
});

t("Паритет: пресеты каталогов — рабочие адреса", () => {
  ok(Array.isArray(APP.LISTING_PRESETS) && APP.LISTING_PRESETS.length > 0, "пресеты пусты");
  APP.LISTING_PRESETS.forEach((u) => ok(/^https:\/\/\S+$/.test(u), "не адрес: " + u));
});

/* ---------- 18. Устойчивый сбор: много движков, ридеры, 2 перехода ---------- */

t("extractLinks: решает относительные адреса и выкидывает мусор", () => {
  const html = '<a href="/firma/abc">ABC</a>' +
               '<a href="mailto:a@b.pl">mail</a>' +
               '<a href="#top">top</a>' +
               '<a href="https://hydron.com.pl/">HYDRON</a>';
  const got = S.__test.extractLinks(html, "https://kat.pl/lista");
  eq(got.length, 2, "должны остаться только две ссылки");
  eq(got[0].url, "https://kat.pl/firma/abc");
  eq(got[1].url, "https://hydron.com.pl/");
});

t("parseMarkdownLinks: разбор ответа текстового ридера", () => {
  const md = "Список: [HYDRON](https://hydron.com.pl/oferta) и [TOBI](https://wezetobi.pl)";
  const got = S.__test.parseMarkdownLinks(md);
  eq(got.length, 2);
  eq(got[1].url, "https://wezetobi.pl");
});

t("unwrapRedirect: разворачивает редиректы поисковиков", () => {
  eq(S.__test.unwrapRedirect("https://duckduckgo.com/l/?uddg=https%3A%2F%2Fticon.pl%2F"),
     "https://ticon.pl/");
  eq(S.__test.unwrapRedirect("https://ticon.pl/x?ref=1"), "https://ticon.pl/x?ref=1",
     "без редиректа адрес не трогаем");
});

t("parseGenericSerp: выдача любого движка — без соцсетей, каталогов и дублей", () => {
  const html = '<a href="https://www.mojeek.com/about">o nas</a>' +
               '<a href="https://facebook.com/hydron">fb</a>' +
               '<a href="https://panoramafirm.pl/firma/x">katalog</a>' +
               '<a href="https://hydron.com.pl/">HYDRON hurtownia</a>' +
               '<a href="https://www.hydron.com.pl/oferta">oferta</a>' +
               '<a href="https://ticon.pl/">TICON</a>';
  const got = S.__test.parseGenericSerp(html, "www.mojeek.com");
  eq(got.map((x) => x.domain), ["hydron.com.pl", "ticon.pl"]);
  eq(got[0].title, "HYDRON hurtownia");
});

t("parseSearxJson: берёт результаты из JSON", () => {
  const got = S.__test.parseGenericSerp ? S.parseSearxJson(JSON.stringify({
    results: [
      { url: "https://hydron.com.pl/", title: "HYDRON", content: "hurtownia ży" },
      { url: "https://facebook.com/x", title: "fb" }
    ]
  })) : [];
  eq(got.length, 1, "соцсети должны отсекаться");
  eq(got[0].domain, "hydron.com.pl");
});

t("looksBlocked: узнаёт антибот", () => {
  ok(S.looksBlocked("<html><title>Just a moment...</title>"));
  ok(S.looksBlocked("Please verify you are human"));
  ok(!S.looksBlocked("<html><a href='https://hydron.com.pl'>HYDRON</a>"));
});

t("looksLikeProfileUrl: карточка фирмы против мусора", () => {
  const list = "https://www.plastech.pl/katalog-firm/kategoria/Weze-102";
  ok(S.looksLikeProfileUrl("https://www.plastech.pl/katalog-firm/firma/hydron-55", "plastech.pl", list));
  ok(!S.looksLikeProfileUrl("https://www.plastech.pl/logo.png", "plastech.pl", list));
  ok(!S.looksLikeProfileUrl("https://hydron.com.pl/firma", "plastech.pl", list), "чужой домен — не карточка");
  ok(!S.looksLikeProfileUrl(list, "plastech.pl", list), "сама страница-список не карточка");
});

t("parseProfile: из карточки берёт сайт, название и NIP", () => {
  const html = '<title>Katalog firm</title><h1>HYDRON sp. z o.o.</h1>' +
               '<p>NIP: 5040002752</p>' +
               '<a href="/katalog-firm/kategoria/inne">inne</a>' +
               '<a href="https://facebook.com/hydron">fb</a>' +
               '<a href="https://sklep.hydron.com.pl/">strona firmy</a>';
  const got = S.parseProfile(html, "https://plastech.pl/katalog-firm/firma/hydron", "plastech.pl");
  eq(got.website, "https://sklep.hydron.com.pl");
  eq(got.title, "HYDRON sp. z o.o.");
  eq(got.nip, "5040002752");
});

t("extractDomainsFromText: вытаскивает домены из вставленного текста", () => {
  const txt = "HYDRON — https://sklep.hydron.com.pl/oferta · почта biuro@ticon.pl \n" +
              "TOBI wezetobi.pl · facebook.com/tobi · styles.css";
  const got = S.extractDomainsFromText(txt).map((x) => x.domain);
  ok(got.includes("sklep.hydron.com.pl"), "должен найти адрес с путём");
  ok(got.includes("wezetobi.pl"), "должен найти голый домен");
  ok(!got.some((d) => d.includes("facebook")), "соцсети исключены");
  ok(!got.some((d) => d.includes("ticon")), "домен из почты брать нельзя");
  ok(!got.some((d) => d.includes("styles")), "имена файлов не домены");
});

await ta("fetchText: при антиботе уходит на текстовой ридер", async () => {
  const seen = [];
  mockFetch(async (u) => {
    seen.push(String(u));
    if (String(u).startsWith("https://r.jina.ai/")) {
      return resp("<a href=\"https://hydron.com.pl\">HYDRON</a>", { ct: "text/html" });
    }
    return resp("Just a moment... cf-browser-verification", { ct: "text/html" });
  });
  const got = await S.fetchText("https://kat.pl/lista");
  restoreFetch();
  ok(got.ok, "ридер должен был спасти запрос");
  eq(got.via, "r.jina.ai");
  ok(seen.length >= 2, "сначала напрямую, потом ридер");
});

await ta("fetchText: allowProxy=false не ходит на ридеры", async () => {
  let n = 0;
  mockFetch(async () => { n++; return resp("", { status: 403, ct: "text/html" }); });
  const got = await S.fetchText("https://kat.pl/x", { allowProxy: false });
  restoreFetch();
  ok(!got.ok);
  eq(n, 1, "ровно один запрос");
  eq(got.status, 403);
});

await ta("webSearchMulti: DuckDuckGo заблокирован — работает следующий движок", async () => {
  mockFetch(async (u) => {
    const s = String(u);
    if (s.includes("duckduckgo.com")) return resp("", { status: 202, ct: "text/html" });
    if (s.includes("mojeek.com")) {
      return resp('<a href="https://www.mojeek.com/about">o</a>' +
                  '<a href="https://hydron.com.pl/">HYDRON hurtownia</a>' +
                  '<a href="https://ticon.pl/">TICON</a>', { ct: "text/html" });
    }
    return resp("", { status: 500, ct: "text/html" });
  });
  const got = await S.webSearchMulti("hurtownia w\u0119\u017cy", { proxy: false, limit: 10 });
  restoreFetch();
  ok(got.ok, "должен был найти через второй движок: " + (got.error || ""));
  ok(/Mojeek/.test(got.engine), "в журнал нужно имя движка, получено: " + got.engine);
  eq(got.results.map((x) => x.domain), ["hydron.com.pl", "ticon.pl"]);
  ok(got.tried.some((x) => /DuckDuckGo/.test(x)), "провал DDG должен быть виден");
});

await ta("webSearchMulti: все движки отказали — честный ответ со списком попыток", async () => {
  mockFetch(async () => resp("", { status: 429, ct: "text/html" }));
  const got = await S.webSearchMulti("test", { proxy: false });
  restoreFetch();
  ok(!got.ok);
  ok(got.tried.length >= 3, "должны быть перебраны несколько движков");
  ok(/Ни один поисковик/.test(got.error));
});

await ta("crawlListingDeep: каталог без внешних ссылок — второй переход в карточки", async () => {
  const list = "https://www.plastech.pl/katalog-firm/kategoria/Weze-102";
  mockFetch(async (u) => {
    const s = String(u);
    if (s.includes("/kategoria/")) {
      return resp(
        '<a href="/katalog-firm/firma/hydron-1">HYDRON</a>' +
        '<a href="/katalog-firm/firma/ticon-2">TICON</a>' +
        '<a href="https://facebook.com/plastech">fb</a>',
        { ct: "text/html" }
      );
    }
    if (s.includes("/firma/hydron-1")) {
      return resp('<h1>HYDRON sp. z o.o.</h1><p>NIP 5040002752</p>' +
                  '<a href="https://sklep.hydron.com.pl/">www</a>', { ct: "text/html" });
    }
    if (s.includes("/firma/ticon-2")) {
      return resp('<h1>TICON</h1><a href="https://ticon.pl/">www</a>', { ct: "text/html" });
    }
    return resp("", { status: 404, ct: "text/html" });
  });
  const got = await S.crawlListingDeep(list, { limit: 20 });
  restoreFetch();
  ok(got.ok, got.error || "");
  eq(got.direct, 0, "на странице-списке внешних сайтов не было");
  eq(got.profiles, 2, "должны были открыться две карточки");
  eq(got.results.map((x) => x.domain), ["sklep.hydron.com.pl", "ticon.pl"]);
  eq(got.results[0].nip, "5040002752", "NIP из карточки нужно сохранить");
  eq(got.results[0].title, "HYDRON sp. z o.o.");
});

await ta("crawlListingDeep: есть внешние ссылки — второй переход не нужен", async () => {
  let profileHits = 0;
  mockFetch(async (u) => {
    const s = String(u);
    if (s.includes("/firma/")) { profileHits++; return resp("", { status: 404 }); }
    return resp(
      '<a href="https://a-tech.pl">A</a><a href="https://b-tech.pl">B</a>' +
      '<a href="https://c-tech.pl">C</a><a href="https://d-tech.pl">D</a>' +
      '<a href="https://e-tech.pl">E</a><a href="/katalog-firm/firma/x">x</a>',
      { ct: "text/html" }
    );
  });
  const got = await S.crawlListingDeep("https://kat.pl/lista", { limit: 20 });
  restoreFetch();
  ok(got.ok);
  eq(got.direct, 5);
  eq(profileHits, 0, "лишние загрузки карточек не нужны");
});

t("mapNominatim: адрес, сайт и телефон из extratags", () => {
  const got = ST.mapNominatim({
    name: "Hurtownia W\u0119\u017cy",
    display_name: "Hurtownia W\u0119\u017cy, Warszawa, Polska",
    type: "trade",
    address: { road: "Nastrojowa", house_number: "25", city: "Warszawa", postcode: "02-441" },
    extratags: { website: "hurtwez.pl", "contact:phone": "+48 22 111 22 33", shop: "trade" }
  });
  eq(got.city, "Warszawa");
  eq(got.address, "Nastrojowa 25, 02-441 Warszawa");
  eq(got.website, "https://hurtwez.pl");
  eq(got.phone, "+48 22 111 22 33");
  eq(got.source, "OpenStreetMap");
});

await ta("/api/search overpass: все зеркала 429 — подхватывает Nominatim", async () => {
  mockFetch(async (u) => {
    const s = String(u);
    if (s.includes("overpass")) return resp("", { status: 429, ct: "text/html" });
    if (s.includes("nominatim.openstreetmap.org")) {
      return resp([{
        name: "TICON",
        display_name: "TICON, Pozna\u0144",
        address: { city: "Pozna\u0144" },
        extratags: { website: "https://ticon.pl" }
      }]);
    }
    return resp("", { status: 500 });
  });
  const res = mockRes();
  await searchHandler(mockReq({ source: "overpass", query: "w\u0119\u017c" }), res);
  restoreFetch();
  ok(res.payload.ok, "падение Overpass не должно убивать источник: " + (res.payload.error || ""));
  eq(res.payload.leads.length, 1);
  ok(/Nominatim/.test(res.payload.engine || ""), "в журнале надо показать подмену источника");
});

await ta("/api/search text: домены из вставленного текста", async () => {
  const res = mockRes();
  await searchHandler(mockReq({
    source: "text",
    text: "1. HYDRON https://sklep.hydron.com.pl/oferta \n2. TOBI wezetobi.pl \n3. fb: facebook.com/x"
  }), res);
  ok(res.payload.ok, res.payload.error || "");
  eq(res.payload.leads.length, 2);
  eq(res.payload.leads[0].source, "Вставка");
  eq(Object.keys(res.payload.leads[0]), C.CSV_COLUMNS, "колонки обязаны совпадать с CRM");
});

await ta("/api/search text: пустой результат — понятная ошибка", async () => {
  const res = mockRes();
  await searchHandler(mockReq({ source: "text", text: "нет тут никаких адресов" }), res);
  ok(!res.payload.ok);
  ok(/не нашлось/.test(res.payload.error));
});

/* ---------- итог ---------- */
console.log("");
if (fails.length) {
  console.log("ПРОВАЛЕНО: " + fails.length + "  |  Пройдено: " + pass + "\n");
  fails.forEach((f, i) => console.log("  " + (i + 1) + ") " + f));
  process.exit(1);
} else {
  console.log("Все тесты пройдены: " + pass);
  process.exit(0);
}
