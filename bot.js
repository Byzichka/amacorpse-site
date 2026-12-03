import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const token = process.env.TELEGRAM_BOT_TOKEN;
const ownerChatIds = [
  ...new Set(
    (process.env.TELEGRAM_OWNER_CHAT_ID || "")
      .split(",")
      .map((chatId) => chatId.trim())
      .filter(Boolean),
  ),
];
const ownerChatId = ownerChatIds[0];
const apiUrl = `https://api.telegram.org/bot${token}`;
const statePath = path.join(__dirname, "data", "reply-targets.json");
const maxIncomingLength = 3500;
const maxReplyLength = 4000;

if (!token || !ownerChatId) {
  throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_CHAT_ID before starting the bot.");
}

async function callTelegram(method, payload) {
  const response = await fetch(`${apiUrl}/${method}`, {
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

async function loadReplyTargets() {
  try {
    const contents = await fs.readFile(statePath, "utf8");
    const entries = Object.entries(JSON.parse(contents));
    return new Map(entries.map(([targetKey, value]) => [
      targetKey,
      typeof value === "string" ? { chatId: value } : value,
    ]));
  } catch (error) {
    if (error.code === "ENOENT") return new Map();
    throw error;
  }
}

const replyTargets = await loadReplyTargets();

async function saveReplyTargets() {
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  const temporaryPath = `${statePath}.tmp`;
  await fs.writeFile(temporaryPath, JSON.stringify(Object.fromEntries(replyTargets)), "utf8");
  await fs.rename(temporaryPath, statePath);
}

async function sendMessage(chatId, text, replyToMessageId) {
  const payload = { chat_id: chatId, text };
  if (replyToMessageId) payload.reply_to_message_id = replyToMessageId;
  return callTelegram("sendMessage", payload);
}

async function handleOwnerMessage(message, ownerChatId) {
  if (!message.reply_to_message || !message.text) return;

  const adminMessageId = String(message.reply_to_message.message_id);
  let target = replyTargets.get(`${ownerChatId}:${adminMessageId}`);

  if (!target && ownerChatId === ownerChatIds[0]) {
    target = replyTargets.get(adminMessageId);
  }

  if (!target) {
    await sendMessage(ownerChatId, "Не нашла получателя для этого ответа. Ответьте именно на сообщение с вопросом.");
    return;
  }

  if (target.questionId && replyTargets.has(`answered:${target.questionId}`)) {
    await sendMessage(ownerChatId, "На этот вопрос уже ответили.");
    return;
  }

  if (message.text.length > maxReplyLength) {
    await sendMessage(ownerChatId, "Ответ слишком длинный для Telegram. Сократите его и отправьте ещё раз.");
    return;
  }

  await sendMessage(target.chatId, message.text);

  if (target.questionId) {
    replyTargets.set(`answered:${target.questionId}`, true);
  } else {
    replyTargets.delete(`${ownerChatId}:${adminMessageId}`);
    if (ownerChatId === ownerChatIds[0]) {
      replyTargets.delete(adminMessageId);
    }
  }

  await saveReplyTargets();
  await sendMessage(ownerChatId, "Ответ отправлен автору лично.");
}

async function handleVisitorMessage(message) {
  const chatId = String(message.chat.id);

  if (message.chat.type !== "private") return;

  if (message.text && /^\/start(?:@\w+)?(?:\s|$)/i.test(message.text)) {
    await sendMessage(chatId, "Привет! Напиши сюда свой вопрос или предложение — Амалия получит его лично и сможет ответить тебе в этом чате.");
    return;
  }

  if (!message.text) {
    await sendMessage(chatId, "Пока бот принимает только текстовые вопросы и предложения.");
    return;
  }

  if (message.text.length > maxIncomingLength) {
    await sendMessage(chatId, "Сообщение слишком длинное. Пожалуйста, сократи его до 3500 символов.");
    return;
  }

  const questionId = `${chatId}:${message.message_id}`;
  for (const adminChatId of ownerChatIds) {
    const adminMessage = await sendMessage(
      adminChatId,
      `Новое сообщение от посетителя:\n\n${message.text}\n\nОтветьте на это сообщение, чтобы написать автору лично.`,
    );
    replyTargets.set(
      `${adminChatId}:${adminMessage.message_id}`,
      { chatId, questionId },
    );
  }
  await saveReplyTargets();
  await sendMessage(chatId, "Сообщение отправлено. Если администратор ответит, ответ придёт сюда лично.");
}

async function handleUpdate(update) {
  const message = update.message;
  if (!message) return;

  const chatId = String(message.chat.id);
  if (ownerChatIds.includes(chatId)) {
    if (message.text && /^\/start(?:@\w+)?(?:\s|$)/i.test(message.text)) {
      await sendMessage(chatId, "Бот подключён. Вопросы от посетителей сайта будут приходить сюда. Ответьте на сообщение, чтобы отправить ответ лично.");
      return;
    }

    await handleOwnerMessage(message, chatId);
    return;
  }

  await handleVisitorMessage(message);
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function run() {
  let offset = 0;
  console.log("Telegram bot is polling for messages.");

  while (true) {
    let updates;
    try {
      updates = await callTelegram("getUpdates", {
        offset,
        timeout: 25,
        allowed_updates: ["message"],
      });
    } catch (error) {
      console.error("Telegram polling failed:", error.message);
      await sleep(3000);
      continue;
    }

    for (const update of updates) {
      try {
        await handleUpdate(update);
        offset = update.update_id + 1;
      } catch (error) {
        console.error(`Could not process update ${update.update_id}:`, error.message);
        await sleep(3000);
        break;
      }
    }
  }
}

run().catch((error) => {
  console.error("Bot stopped:", error.message);
  process.exitCode = 1;
});
