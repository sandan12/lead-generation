// Классификация лида под ICP SilvoTech. С ИИ или по правилам, если ключа нет.
import {
  jsonResponse, readBody, fetchWithTimeout,
  SYSTEM_PROMPT, buildUserPrompt, parseAiJson, sanitizeAiResult,
  buildAiRequest, readAiResponse, classifyByRules, buildSignals, AI_PROVIDERS,
  applyOfficialRules, scoreLead
} from "./_lib/core.js";

export const config = { maxDuration: 30 };

async function classifyWithAi(lead, cfg) {
  const provider = String(cfg.provider || "groq");
  const apiKey = String(cfg.apiKey || "").trim();
  if (!apiKey) return { error: "Нет ключа ИИ" };

  const { url, init } = buildAiRequest(
    provider, cfg.model, apiKey, SYSTEM_PROMPT, buildUserPrompt(lead), cfg.baseUrl
  );

  let r;
  try {
    r = await fetchWithTimeout(url, init, 25000);
  } catch (e) {
    return { error: "ИИ не ответил: " + (e.message || "timeout") };
  }

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    let hint = "";
    if (r.status === 401) hint = " Ключ неверный.";
    if (r.status === 429) hint = " Лимит запросов — снизьте скорость в настройках.";
    if (r.status === 404) hint = " Модель не найдена — проверьте название модели.";
    return { error: "ИИ ошибка " + r.status + "." + hint + " " + t.slice(0, 180) };
  }

  const data = await r.json().catch(() => null);
  if (!data) return { error: "ИИ вернул не JSON" };
  const raw = readAiResponse(provider, data);
  const parsed = parseAiJson(raw);
  const clean = sanitizeAiResult(parsed, lead);
  if (!clean) return { error: "ИИ вернул неразборчивый ответ" };
  return { result: clean };
}

// Жёсткие бизнес-правила поверх ИИ: пользователь явно исключил фарму и производителей шлангов.
export function applyHardRules(result) {
  if (!result) return result;
  if (result.is_pharma && result.tier !== "X") {
    return Object.assign({}, result, {
      tier: "X",
      dlaczego: "Фарма/медицина — исключено по вашему правилу (там только тендеры). " + (result.dlaczego || ""),
      nastepny_krok: "Не звонить."
    });
  }
  if (result.is_hose_manufacturer && result.has_food_silicone && result.tier !== "X") {
    return Object.assign({}, result, {
      tier: "X",
      dlaczego: "Сам производит силиконовые пищевые шланги — прямой конкурент. " + (result.dlaczego || ""),
      nastepny_krok: "Не звонить."
    });
  }
  return result;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return jsonResponse(res, 405, { ok: false, error: "Нужен POST" });
  let body;
  try { body = await readBody(req); } catch { return jsonResponse(res, 400, { ok: false, error: "Плохой JSON" }); }

  const lead = body.lead || {};
  const ai = body.ai || {};
  const useAi = !!ai.enabled && !!String(ai.apiKey || "").trim();

  // Официальные данные реестров из шага обогащения. Они весят больше ИИ.
  const official = lead.official || body.official || null;

  // Финализация: реестр поверх любого движка + скоринг для сортировки
  const finalize = (r, engine, warning) => {
    let out = applyOfficialRules(r, official);
    if (!out.signals) out.signals = buildSignals(lead);
    const sc = scoreLead(lead, out.signals, official);
    out.score = sc.score;
    out.scoreParts = sc.parts;
    out.pkdMatch = sc.pkdMatch;
    const payload = { ok: true, result: out, engine };
    if (warning) payload.warning = warning;
    return jsonResponse(res, 200, payload);
  };

  try {
    if (!useAi) {
      return finalize(classifyByRules(lead), "rules");
    }
    const out = await classifyWithAi(lead, ai);
    if (out.error) {
      // Не теряем лид: падаем на правила и честно говорим об этом
      const r = classifyByRules(lead);
      r.dlaczego = "[ИИ недоступен, решено по правилам] " + r.dlaczego;
      return finalize(r, "rules", out.error);
    }
    return finalize(applyHardRules(out.result), "ai");
  } catch (e) {
    return finalize(classifyByRules(lead), "rules", String(e && e.message ? e.message : e));
  }
}

// Проверка ключа из интерфейса
export const __test = { classifyWithAi, applyHardRules, AI_PROVIDERS };
