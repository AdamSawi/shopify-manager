const crypto = require("node:crypto");

function normalizeShop(shop) {
  const normalized = String(shop || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(normalized)) {
    throw new Error("Invalid shop domain");
  }
  return normalized;
}

function verifyShopifyHmac(query, secret) {
  const params = new URLSearchParams(query);
  const hmac = params.get("hmac");
  if (!hmac) return false;

  params.delete("hmac");
  params.delete("signature");

  const message = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  const digest = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("hex");

  if (digest.length !== hmac.length) return false;
  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(hmac));
}

function buildAuthUrl(shop, config) {
  const normalizedShop = normalizeShop(shop);
  const redirectUri = new URL("/api/auth/callback", config.appUrl).toString();
  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = new URL(`https://${normalizedShop}/admin/oauth/authorize`);

  authUrl.searchParams.set("client_id", config.apiKey);
  authUrl.searchParams.set("scope", config.scopes);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);

  return { authUrl: authUrl.toString(), state };
}

function verifyShopifyWebhookHmac(rawBody, hmacHeader, secret) {
  if (!hmacHeader || !secret) return false;

  const digest = crypto.createHmac("sha256", secret).update(rawBody).digest("base64");
  if (digest.length !== hmacHeader.length) return false;

  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(hmacHeader));
}

async function exchangeCodeForOfflineToken({ shop, code, config }) {
  const normalizedShop = normalizeShop(shop);
  const response = await fetch(`https://${normalizedShop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: config.apiKey,
      client_secret: config.apiSecret,
      code,
    }),
  });

  let json;
  try {
    json = await response.json();
  } catch {
    throw new Error(`OAuth token exchange failed: Shopify returned HTTP ${response.status}`);
  }

  if (!response.ok || !json.access_token) {
    throw new Error(`OAuth token exchange failed: ${JSON.stringify(json)}`);
  }

  return {
    shop: normalizedShop,
    accessToken: json.access_token,
    scope: json.scope || "",
    isOnline: false,
  };
}

module.exports = {
  buildAuthUrl,
  exchangeCodeForOfflineToken,
  normalizeShop,
  verifyShopifyHmac,
  verifyShopifyWebhookHmac,
};
