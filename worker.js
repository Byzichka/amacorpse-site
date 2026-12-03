const maxIncomingLength = 3500;
const maxReplyLength = 4000;

async function telegramRequest(env, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(`${method} failed: ${result.description || response.statusText}`);
  }

  return result.result;
}

async function sendMessage(env, chatId, text) {
  return telegramRequest(env, "sendMessage", { chat_id: chatId, text });
}

function parseOwnerChatIds(value) {
  return [...new Set((value || "").split(",").map((chatId) => chatId.trim()).filter(Boolean))];
}

async function handleOwnerMessage(env, message, ownerChatId, ownerChatIds) {
  if (!message.text) return;

  if (/^\/start(?:@\w+)?(?:\s|$)/i.test(message.text)) {
    await sendMessage(
      env,
      ownerChatId,
      "Бот подключён. Вопросы от посетителей сайта будут приходить сюда. Ответьте на сообщение, чтобы отправить ответ лично.",
    );
    return;
  }

  if (!message.reply_to_message) return;

  const adminMessageId = message.reply_to_message.message_id;
  let target = await env.DB
    .prepare("SELECT visitor_chat_id, question_id FROM reply_targets_multi WHERE admin_chat_id = ? AND admin_message_id = ?")
    .bind(ownerChatId, adminMessageId)
    .first();
  let legacyTarget = false;

  if (!target && ownerChatId === ownerChatIds[0]) {
    target = await env.DB
      .prepare("SELECT visitor_chat_id FROM reply_targets WHERE admin_message_id = ?")
      .bind(adminMessageId)
      .first();
    legacyTarget = Boolean(target);
  }

  if (!target) {
    await sendMessage(
      env,
      ownerChatId,
      "Не нашла получателя для этого ответа. Ответьте именно на сообщение с вопросом.",
    );
    return;
  }

  if (message.text.length > maxReplyLength) {
    await sendMessage(
      env,
      ownerChatId,
      "Ответ слишком длинный для Telegram. Сократите его и отправьте ещё раз.",
    );
    return;
  }

  if (target.question_id) {
    const claim = await env.DB
      .prepare("INSERT OR IGNORE INTO reply_claims (question_id, claimed_at) VALUES (?, ?)")
      .bind(target.question_id, Date.now())
      .run();

    if (claim.meta.changes === 0) {
      await sendMessage(env, ownerChatId, "На этот вопрос уже ответили. Посетитель уже получил ответ лично.");
      return;
    }

    try {
      await sendMessage(env, target.visitor_chat_id, message.text);
    } catch (error) {
      await env.DB
        .prepare("DELETE FROM reply_claims WHERE question_id = ?")
        .bind(target.question_id)
        .run();
      throw error;
    }
  } else {
    await sendMessage(env, target.visitor_chat_id, message.text);
    if (legacyTarget) {
      await env.DB
        .prepare("DELETE FROM reply_targets WHERE admin_message_id = ?")
        .bind(adminMessageId)
        .run();
    }
  }

  await sendMessage(env, ownerChatId, "Ответ отправлен автору лично.");
}

async function handleVisitorMessage(env, message, ownerChatIds) {
  if (message.chat.type !== "private") return;

  const chatId = String(message.chat.id);

  if (message.text && /^\/start(?:@\w+)?(?:\s|$)/i.test(message.text)) {
    await sendMessage(
      env,
      chatId,
      "Привет! Напиши сюда свой вопрос или предложение — команда сайта получит его и сможет ответить тебе в этом чате.",
    );
    return;
  }

  if (!message.text) {
    await sendMessage(env, chatId, "Пока бот принимает только текстовые вопросы и предложения.");
    return;
  }

  if (message.text.length > maxIncomingLength) {
    await sendMessage(env, chatId, "Сообщение слишком длинное. Пожалуйста, сократи его до 3500 символов.");
    return;
  }

  const questionId = `${chatId}:${message.message_id}`;
  for (const ownerChatId of ownerChatIds) {
    const adminMessage = await sendMessage(
      env,
      ownerChatId,
      `Новое сообщение от посетителя:\n\n${message.text}\n\nОтветьте на это сообщение, чтобы написать автору лично.`,
    );
    await env.DB
      .prepare("INSERT OR REPLACE INTO reply_targets_multi (admin_chat_id, admin_message_id, visitor_chat_id, question_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(ownerChatId, adminMessage.message_id, chatId, questionId, Date.now())
      .run();
  }
  await sendMessage(env, chatId, "Сообщение отправлено. Если на него ответят, ответ придёт сюда лично.");
}

async function handleUpdate(env, update, ownerChatIds) {
  const message = update.message;
  if (!message) return;

  const chatId = String(message.chat.id);
  if (ownerChatIds.includes(chatId)) {
    await handleOwnerMessage(env, message, chatId, ownerChatIds);
    return;
  }

  await handleVisitorMessage(env, message, ownerChatIds);
}

async function expectedWebhookSecret(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("Telegram contact bot is online.");
    }

    if (url.pathname !== "/telegram") {
      return new Response("Not found", { status: 404 });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const ownerChatIds = parseOwnerChatIds(env.TELEGRAM_OWNER_CHAT_ID);
    if (!env.TELEGRAM_BOT_TOKEN || ownerChatIds.length === 0 || !env.DB) {
      console.error("Required Worker secrets or D1 binding are missing.");
      return new Response("Worker is not configured", { status: 503 });
    }

    const expectedSecret = await expectedWebhookSecret(env.TELEGRAM_BOT_TOKEN);
    if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== expectedSecret) {
      return new Response("Unauthorized", { status: 403 });
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    try {
      const alreadyProcessed = await env.DB
        .prepare("SELECT update_id FROM processed_updates WHERE update_id = ?")
        .bind(update.update_id)
        .first();
      if (alreadyProcessed) return new Response("OK");

      await handleUpdate(env, update, ownerChatIds);
      await env.DB
        .prepare("INSERT OR IGNORE INTO processed_updates (update_id, processed_at) VALUES (?, ?)")
        .bind(update.update_id, Date.now())
        .run();

      if (update.update_id % 100 === 0) {
        const retentionCutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        await env.DB
          .prepare("DELETE FROM processed_updates WHERE processed_at < ?")
          .bind(Date.now() - 7 * 24 * 60 * 60 * 1000)
          .run();
        await env.DB
          .prepare("DELETE FROM reply_targets_multi WHERE created_at < ?")
          .bind(retentionCutoff)
          .run();
        await env.DB
          .prepare("DELETE FROM reply_claims WHERE claimed_at < ?")
          .bind(retentionCutoff)
          .run();
      }

      return new Response("OK");
    } catch (error) {
      console.error("Telegram update processing failed:", error.message);
      return new Response("Webhook processing failed", { status: 500 });
    }
  },
};
