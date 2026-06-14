const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { Writable } = require("node:stream");
const { serveMediaIndex, servePublicMedia } = require("./mediaServer");

function makeConfig(mediaDir) {
  return {
    apiKey: "test-key",
    apiSecret: "test-secret",
    appUrl: "https://backend.example.test",
    apiVersion: "2026-07",
    scopes: "write_products",
    port: 1,
    sessionStorePath: path.join(mediaDir, "sessions.json"),
    publicMediaDir: mediaDir,
  };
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

async function callHandler(handler, { method = "GET", url }, config) {
  const response = new MockResponse();
  const done = new Promise((resolve) => response.once("finish", resolve));
  handler({ method, url, headers: { host: "backend.example.test" } }, response, config);
  await done;
  return response;
}

function parseJson(response) {
  return JSON.parse(response.body.toString("utf8"));
}

test("media routes serve known image files and list stable public URLs", async () => {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), "shopify-manager-media-"));
  fs.writeFileSync(path.join(mediaDir, "fixture.png"), Buffer.from("png"));
  const config = makeConfig(mediaDir);

  const index = await callHandler(serveMediaIndex, { url: "/api/media" }, config);
  assert.equal(index.statusCode, 200);
  const json = parseJson(index);
  assert.equal(json.mediaDir, mediaDir);
  assert.deepEqual(json.media, [
    {
      name: "fixture.png",
      url: "https://backend.example.test/media/fixture.png",
    },
  ]);

  const image = await callHandler(servePublicMedia, { url: "/media/fixture.png" }, config);
  assert.equal(image.statusCode, 200);
  assert.equal(image.headers["content-type"], "image/png");
  assert.equal(image.body.toString("utf8"), "png");
});

test("media routes support HEAD without a response body", async () => {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), "shopify-manager-media-"));
  fs.writeFileSync(path.join(mediaDir, "fixture.jpg"), Buffer.from("jpg"));
  const config = makeConfig(mediaDir);

  const index = await callHandler(serveMediaIndex, { method: "HEAD", url: "/api/media" }, config);
  assert.equal(index.statusCode, 200);
  assert.equal(index.body.toString("utf8"), "");

  const image = await callHandler(
    servePublicMedia,
    { method: "HEAD", url: "/media/fixture.jpg" },
    config,
  );
  assert.equal(image.statusCode, 200);
  assert.equal(image.headers["content-type"], "image/jpeg");
  assert.equal(image.headers["content-length"], "3");
  assert.equal(image.body.toString("utf8"), "");
});

test("media routes reject unsafe names, unsupported extensions, and unsupported methods", async () => {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), "shopify-manager-media-"));
  fs.writeFileSync(path.join(mediaDir, "fixture.png"), Buffer.from("png"));
  fs.writeFileSync(path.join(mediaDir, "fixture.txt"), "text");
  const config = makeConfig(mediaDir);

  const traversal = await callHandler(servePublicMedia, { url: "/media/..%2Ffixture.png" }, config);
  assert.equal(traversal.statusCode, 404);

  const nested = await callHandler(servePublicMedia, { url: "/media/nested%2Ffixture.png" }, config);
  assert.equal(nested.statusCode, 404);

  const unsupported = await callHandler(servePublicMedia, { url: "/media/fixture.txt" }, config);
  assert.equal(unsupported.statusCode, 404);

  const mediaPost = await callHandler(
    servePublicMedia,
    { method: "POST", url: "/media/fixture.png" },
    config,
  );
  assert.equal(mediaPost.statusCode, 405);
  assert.equal(mediaPost.headers.allow, "GET, HEAD");
  assert.deepEqual(parseJson(mediaPost).allowedMethods, ["GET", "HEAD"]);

  const indexPost = await callHandler(
    serveMediaIndex,
    { method: "POST", url: "/api/media" },
    config,
  );
  assert.equal(indexPost.statusCode, 405);
  assert.equal(indexPost.headers.allow, "GET, HEAD");
});
