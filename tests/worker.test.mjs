import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import worker from "../worker.js";

class MemoryD1 {
  processedUpdates = new Set();
  replyTargets = new Map();
  replyClaims = new Set();

  prepare(sql) {
    const statement = {
      args: [],
      bind: (...args) => {
        statement.args = args;
        return statement;
      },
      first: async () => {
        const [first, second] = statement.args;
        if (sql.startsWith("SELECT update_id FROM processed_updates")) {
          return this.processedUpdates.has(first) ? { update_id: first } : null;
        }
        if (sql.startsWith("SELECT visitor_chat_id, question_id FROM reply_targets_multi")) {
          return this.replyTargets.get(`${first}:${second}`) || null;
        }
        if (sql.startsWith("SELECT visitor_chat_id FROM reply_targets")) {
          return null;
        }
        throw new Error(`Unexpected D1 query: ${sql}`);
      },
      run: async () => {
        const [first, second, third, fourth, fifth] = statement.args;
        if (sql.startsWith("INSERT OR REPLACE INTO reply_targets_multi")) {
          this.replyTargets.set(`${first}:${second}`, {
            admin_chat_id: first,
            admin_message_id: second,
            visitor_chat_id: third,
            question_id: fourth,
            created_at: fifth,
          });
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("INSERT OR IGNORE INTO reply_claims")) {
          if (this.replyClaims.has(first)) return { meta: { changes: 0 } };
          this.replyClaims.add(first);
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("DELETE FROM reply_claims")) {
          this.replyClaims.delete(first);
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("INSERT OR IGNORE INTO processed_updates")) {
          this.processedUpdates.add(first);
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("DELETE FROM reply_targets_multi")) {
          for (const [key, target] of this.replyTargets) {
            if (target.created_at < first) this.replyTargets.delete(key);
          }
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("DELETE FROM reply_claims")) {
          return { meta: { changes: 1 } };
        }
        if (sql.startsWith("DELETE FROM processed_updates")) {
          return { meta: { changes: 1 } };
        }
        throw new Error(`Unexpected D1 mutation: ${sql}`);
      },
    };
    return statement;
  }
}

async function webhookSecret(token) {
  const digest = await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function telegramRequest(update, secret) {
  return new Request("https://worker.test/telegram", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": secret,
    },
    body: JSON.stringify(update),
  });
}

test("broadcasts to each admin and allows only one private reply", async (t) => {
  const originalFetch = globalThis.fetch;
  const sentMessages = [];
  globalThis.fetch = async (input, options) => {
    const method = new URL(input).pathname.split("/").pop();
    const payload = JSON.parse(options.body);
    sentMessages.push({ method, payload });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 55 } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const token = "test-token";
  const secret = await webhookSecret(token);
  const env = {
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_OWNER_CHAT_ID: "100, 200,100",
    DB: new MemoryD1(),
  };

  const visitorUpdate = {
    update_id: 1,
    message: {
      message_id: 7,
      chat: { id: 300, type: "private" },
      text: "Test question",
    },
  };
  const visitorResponse = await worker.fetch(telegramRequest(visitorUpdate, secret), env);

  assert.equal(visitorResponse.status, 200);
  assert.deepEqual(
    sentMessages.filter(({ payload }) => payload.text.startsWith("Новое сообщение")).map(({ payload }) => payload.chat_id),
    ["100", "200"],
  );
  assert.equal(env.DB.replyTargets.size, 2);

  const adminReply = (updateId, adminId) => ({
    update_id: updateId,
    message: {
      message_id: updateId,
      chat: { id: adminId, type: "private" },
      text: "Private answer",
      reply_to_message: { message_id: 55 },
    },
  });

  const firstReply = await worker.fetch(telegramRequest(adminReply(2, 200), secret), env);
  assert.equal(firstReply.status, 200);
  assert.equal(
    sentMessages.filter(({ payload }) => payload.chat_id === "300" && payload.text === "Private answer").length,
    1,
  );

  const secondReply = await worker.fetch(telegramRequest(adminReply(3, 100), secret), env);
  assert.equal(secondReply.status, 200);
  assert.equal(
    sentMessages.filter(({ payload }) => payload.chat_id === "300" && payload.text === "Private answer").length,
    1,
  );
  assert.ok(sentMessages.some(({ payload }) => payload.chat_id === "100" && payload.text.includes("уже ответили")));
});
