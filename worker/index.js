const ALLOWED_CATEGORIES = new Set([
  "Предложение",
  "Вопрос",
  "Идея",
  "Про стримы",
  "Другое",
]);

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function jsonResponse(body, status, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) {
      return jsonResponse({ error: "origin_not_allowed" }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405, origin);
    }

    if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
      return jsonResponse({ error: "json_required" }, 415, origin);
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
      return jsonResponse({ error: "server_not_configured" }, 500, origin);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: "invalid_json" }, 400, origin);
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return jsonResponse({ error: "invalid_payload" }, 400, origin);
    }

    if (typeof payload.website === "string" && payload.website.trim()) {
      return jsonResponse({ error: "invalid_payload" }, 400, origin);
    }

    const category = typeof payload.category === "string" ? payload.category.trim() : "";
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const message = typeof payload.message === "string" ? payload.message.trim() : "";

    if (!ALLOWED_CATEGORIES.has(category) || name.length > 80 || !message || message.length > 2000) {
      return jsonResponse({ error: "invalid_payload" }, 400, origin);
    }

    const text = [
      "Новое сообщение с сайта amacorpse",
      `Тема: ${category}`,
      `От: ${name || "Анонимно"}`,
      "",
      message,
    ].join("\n");

    let telegramResponse;
    try {
      telegramResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text,
          disable_web_page_preview: true,
        }),
      });
    } catch (error) {
      console.error("Telegram request failed", error);
      return jsonResponse({ error: "telegram_unavailable" }, 502, origin);
    }

    let telegramResult;
    try {
      telegramResult = await telegramResponse.json();
    } catch {
      return jsonResponse({ error: "telegram_invalid_response" }, 502, origin);
    }

    if (!telegramResponse.ok || !telegramResult.ok) {
      console.error("Telegram rejected feedback", telegramResult);
      return jsonResponse({ error: "telegram_rejected_message" }, 502, origin);
    }

    return jsonResponse({ ok: true }, 200, origin);
  },
};
