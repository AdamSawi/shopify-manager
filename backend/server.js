const http = require("node:http");
const { getConfig, requireConfig, requirePublicBackendConfig } = require("./config");
const { serveMediaIndex, servePublicMedia } = require("./mediaServer");
const {
  buildAuthUrl,
  exchangeCodeForOfflineToken,
  normalizeShop,
  verifyShopifyHmac,
  verifyShopifyWebhookHmac,
} = require("./oauth");
const {
  createAdminClientForShop,
  createSessionStore,
  getStoredSessionForShop,
} = require("./shopifyAdminClient");

const pendingOAuthStates = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;

function sendJson(response, statusCode, payload, headers = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function redirect(response, location) {
  response.writeHead(302, { Location: location });
  response.end();
}

function saveOAuthState(state, shop) {
  pendingOAuthStates.set(state, {
    shop,
    expiresAt: Date.now() + STATE_TTL_MS,
  });
}

function consumeOAuthState(state, shop) {
  const entry = pendingOAuthStates.get(state);
  pendingOAuthStates.delete(state);
  if (!entry || entry.shop !== shop) return false;
  return entry.expiresAt >= Date.now();
}

function requireMethod(request, response, allowedMethods) {
  if (allowedMethods.includes(request.method)) return true;

  sendJson(
    response,
    405,
    { error: "Method not allowed", allowedMethods },
    { Allow: allowedMethods.join(", ") },
  );
  return false;
}

function errorStatusCode(error) {
  if (error.message === "Invalid shop domain") return 400;
  if (error.message.startsWith("No stored Shopify session")) return 404;
  if (
    error.message.startsWith("OAuth token exchange failed") ||
    error.message.startsWith("Shopify Admin API request failed")
  ) {
    return 502;
  }
  return 500;
}

function readRawBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

async function handleRequest(request, response, config) {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (url.pathname === "/health") {
    if (!requireMethod(request, response, ["GET", "HEAD"])) return;
    if (request.method === "HEAD") {
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end();
      return;
    }
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname.startsWith("/media/")) {
    servePublicMedia(request, response, config);
    return;
  }

  if (url.pathname === "/api/media") {
    requirePublicBackendConfig(config);
    serveMediaIndex(request, response, config);
    return;
  }

  if (url.pathname === "/api/auth") {
    if (!requireMethod(request, response, ["GET"])) return;
    requireConfig(config);
    const shop = normalizeShop(url.searchParams.get("shop"));
    const { authUrl, state } = buildAuthUrl(shop, config);
    saveOAuthState(state, shop);
    redirect(response, authUrl);
    return;
  }

  if (url.pathname === "/api/auth/callback") {
    if (!requireMethod(request, response, ["GET"])) return;
    requireConfig(config);
    if (!verifyShopifyHmac(url.searchParams, config.apiSecret)) {
      sendJson(response, 401, { error: "Invalid Shopify OAuth HMAC" });
      return;
    }

    const shop = normalizeShop(url.searchParams.get("shop"));
    const state = url.searchParams.get("state");
    if (!state || !consumeOAuthState(state, shop)) {
      sendJson(response, 401, { error: "Invalid Shopify OAuth state" });
      return;
    }

    const code = url.searchParams.get("code");
    if (!code) {
      sendJson(response, 400, { error: "Missing OAuth code" });
      return;
    }

    const session = await exchangeCodeForOfflineToken({ shop, code, config });
    createSessionStore(config).save(session);
    sendJson(response, 200, {
      ok: true,
      shop: session.shop,
      scope: session.scope,
      message: "Offline Admin API session stored for backend reuse.",
    });
    return;
  }

  if (url.pathname === "/api/admin/session") {
    if (!requireMethod(request, response, ["GET"])) return;
    requireConfig(config);
    const shop = normalizeShop(url.searchParams.get("shop"));
    const session = getStoredSessionForShop(shop, config);
    sendJson(response, 200, {
      shop: session.shop,
      scope: session.scope || "",
      isOnline: Boolean(session.isOnline),
      hasAccessToken: Boolean(session.accessToken),
      installedAt: session.installedAt || null,
      updatedAt: session.updatedAt || null,
    });
    return;
  }

  if (url.pathname === "/api/admin/shop") {
    if (!requireMethod(request, response, ["GET"])) return;
    requireConfig(config);
    const shop = normalizeShop(url.searchParams.get("shop"));
    const client = createAdminClientForShop(shop, config);
    const json = await client.graphql(`#graphql
      query CurrentShop {
        shop {
          id
          name
          myshopifyDomain
        }
      }
    `);
    sendJson(response, 200, json.data.shop);
    return;
  }

  if (url.pathname === "/api/webhooks/app-uninstalled") {
    if (!requireMethod(request, response, ["POST"])) return;
    requireConfig(config);

    const rawBody = await readRawBody(request);
    const hmac = request.headers["x-shopify-hmac-sha256"];
    if (!verifyShopifyWebhookHmac(rawBody, hmac, config.apiSecret)) {
      sendJson(response, 401, { error: "Invalid Shopify webhook HMAC" });
      return;
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString("utf8") || "{}");
    } catch {
      sendJson(response, 400, { error: "Invalid webhook JSON payload" });
      return;
    }

    const shopHeader = request.headers["x-shopify-shop-domain"];
    const shop = normalizeShop(shopHeader || payload.shop_domain || payload.domain);
    const removed = createSessionStore(config).delete(shop);

    sendJson(response, 200, {
      ok: true,
      topic: request.headers["x-shopify-topic"] || "app/uninstalled",
      shop,
      removed,
    });
    return;
  }

  sendJson(response, 404, { error: "Not found" });
}

function startServer(config = getConfig()) {
  const server = http.createServer((request, response) => {
    handleRequest(request, response, config).catch((error) => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      sendJson(response, errorStatusCode(error), { error: error.message });
    });
  });

  server.listen(config.port, () => {
    console.log(`Backend listening on http://localhost:${config.port}`);
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  handleRequest,
  startServer,
};
