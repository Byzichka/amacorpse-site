const token = process.env.TELEGRAM_BOT_TOKEN;
const workerUrl = process.env.TELEGRAM_WORKER_URL;

if (!token || !workerUrl) {
  throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WORKER_URL before registering the webhook.");
}

const webhookUrl = new URL("/telegram", workerUrl);
if (webhookUrl.protocol !== "https:") {
  throw new Error("The Cloudflare Worker URL must use HTTPS.");
}

const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
const secretToken = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url: webhookUrl.toString(),
    secret_token: secretToken,
    allowed_updates: ["message"],
  }),
});
const result = await response.json();

if (!response.ok || !result.ok) {
  throw new Error(`Could not register Telegram webhook: ${result.description || response.statusText}`);
}

console.log("Telegram webhook registered successfully.");
