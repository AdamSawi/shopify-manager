const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { Readable, Writable } = require("node:stream");
const { handleRequest } = require("./server");
const { createSessionStore } = require("./shopifyAdminClient");

function makeConfig() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "shopify-manager-server-"));
  return {
    apiKey: "test-key",
    apiSecret: "test-secret",
    appUrl: "https://backend.example.test",
    apiVersion: "2026-07",
    scopes: "write_products",
    port: 3000,
    sessionStorePath: path.join(tempDir, "sessions.json"),
    publicMediaDir: path.join(tempDir, "media"),
  };
}

class MockRequest extends Readable {
  constructor({ method = "GET", url = "/", headers = {}, body = "" } = {}) {
    super();
    this.method = method;
    this.url = url;
    this.headers = headers;
    this._body = Buffer.isBuffer(body) ? body : Buffer.from(body);
  }

  _read() {
    this.push(this._body);
    this._body = null;
    this.push(null);
  }
}

class MockResponse extends Writable {
  constructor() {
    super();
    this.body = Buffer.alloc(0);
    this.headers = {};
    this.statusCode = 0;
  }

  writeHead(statusCode, headers = {}) {
    this.statusCode = statusCode;
    this.headers = Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]),
    );
    return this;
  }

  _write(chunk, _encoding, callback) {
    this.body = Buffer.concat([this.body, Buffer.from(chunk)]);
    callback();
  }
}

async function callHandleRequest(requestOptions, config) {
  const request = new MockRequest(requestOptions);
  const response = new MockResponse();
  const done = new Promise((resolve) => response.once("finish", resolve));
  await handleRequest(request, response, config);
  await done;
  return response;
}

function parseJson(response) {
  return JSON.parse(response.body.toString("utf8"));
}

function signWebhook(body, secret) {
  return crypto.createHmac("sha256", secret).update(body).digest("base64");
}

test("api/admin/session returns sanitized stored session metadata", async () => {
  const config = makeConfig();
  const store = createSessionStore(config);
  store.save({
    shop: "example-shop.myshopify.com",
    accessToken: "test-admin-token",
    scope: "write_products",
    isOnline: false,
    installedAt: "2026-06-13T20:00:00.000Z",
  });

  const response = await callHandleRequest(
    {
      method: "GET",
      url: "/api/admin/session?shop=example-shop.myshopify.com",
      headers: {
        host: "backend.example.test",
      },
    },
    config,
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(parseJson(response), {
    shop: "example-shop.myshopify.com",
    scope: "write_products",
    isOnline: false,
    hasAccessToken: true,
    installedAt: "2026-06-13T20:00:00.000Z",
    updatedAt: store.load("example-shop.myshopify.com").updatedAt,
  });
});

test("app/uninstalled webhook removes stored session for the shop", async () => {
  const config = makeConfig();
  const store = createSessionStore(config);
  store.save({
    shop: "example-shop.myshopify.com",
    accessToken: "test-admin-token",
    scope: "write_products",
    isOnline: false,
  });

  const body = JSON.stringify({ shop_domain: "example-shop.myshopify.com" });
  const response = await callHandleRequest(
    {
      method: "POST",
      url: "/api/webhooks/app-uninstalled",
      headers: {
        host: "backend.example.test",
        "x-shopify-hmac-sha256": signWebhook(body, config.apiSecret),
        "x-shopify-shop-domain": "example-shop.myshopify.com",
        "x-shopify-topic": "app/uninstalled",
      },
      body,
    },
    config,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(store.load("example-shop.myshopify.com"), null);
  assert.deepEqual(parseJson(response), {
    ok: true,
    topic: "app/uninstalled",
    shop: "example-shop.myshopify.com",
    removed: true,
  });
});

test("app/uninstalled webhook rejects invalid HMAC without mutating session store", async () => {
  const config = makeConfig();
  const store = createSessionStore(config);
  store.save({
    shop: "example-shop.myshopify.com",
    accessToken: "test-admin-token",
    scope: "write_products",
    isOnline: false,
  });

  const body = JSON.stringify({ shop_domain: "example-shop.myshopify.com" });
  const response = await callHandleRequest(
    {
      method: "POST",
      url: "/api/webhooks/app-uninstalled",
      headers: {
        host: "backend.example.test",
        "x-shopify-hmac-sha256": "invalid-signature",
        "x-shopify-shop-domain": "example-shop.myshopify.com",
      },
      body,
    },
    config,
  );

  assert.equal(response.statusCode, 401);
  assert.ok(store.load("example-shop.myshopify.com"));
  assert.equal(parseJson(response).error, "Invalid Shopify webhook HMAC");
});

test("app/uninstalled webhook rejects invalid JSON payloads", async () => {
  const config = makeConfig();
  const body = "{";
  const response = await callHandleRequest(
    {
      method: "POST",
      url: "/api/webhooks/app-uninstalled",
      headers: {
        host: "backend.example.test",
        "x-shopify-hmac-sha256": signWebhook(body, config.apiSecret),
        "x-shopify-shop-domain": "example-shop.myshopify.com",
      },
      body,
    },
    config,
  );

  assert.equal(response.statusCode, 400);
  assert.equal(parseJson(response).error, "Invalid webhook JSON payload");
});
