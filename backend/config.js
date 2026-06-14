const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const SHOPIFY_APP_TOML = path.join(ROOT_DIR, "shopify.app.toml");
const ENV_FILE = path.join(ROOT_DIR, ".env");

function loadEnvFile() {
  try {
    const lines = fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }

      const separator = trimmed.indexOf("=");
      const key = trimmed.slice(0, separator).trim();
      const rawValue = trimmed.slice(separator + 1).trim();
      const value = rawValue.replace(/^["']|["']$/g, "");
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function readShopifyAppToml() {
  try {
    return fs.readFileSync(SHOPIFY_APP_TOML, "utf8");
  } catch {
    return "";
  }
}

function readTomlString(key) {
  const toml = readShopifyAppToml();
  const match = toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m"));
  return match ? match[1] : "";
}

function readEnv(name, fallback = "") {
  return process.env[name] || fallback;
}

function normalizeConfiguredPath(value, fallback) {
  const configured = readEnv(value, fallback);
  return path.isAbsolute(configured) ? configured : path.resolve(ROOT_DIR, configured);
}

function getConfig() {
  loadEnvFile();

  const appUrl = readEnv("SHOPIFY_APP_URL", readTomlString("application_url"));

  return {
    apiKey: readEnv("SHOPIFY_API_KEY", readTomlString("client_id")),
    apiSecret: readEnv("SHOPIFY_API_SECRET"),
    appUrl,
    apiVersion: readEnv("SHOPIFY_API_VERSION", "2026-07"),
    scopes: readEnv("SHOPIFY_SCOPES", readTomlString("scopes") || "write_products"),
    port: Number(readEnv("PORT", "3000")),
    sessionStorePath: normalizeConfiguredPath(
      "SHOPIFY_SESSION_STORE_PATH",
      path.join(ROOT_DIR, ".data", "shopify-sessions.json"),
    ),
    publicMediaDir: normalizeConfiguredPath(
      "PUBLIC_MEDIA_DIR",
      path.join("backend", "public", "media"),
    ),
  };
}

function requirePublicBackendConfig(config = getConfig()) {
  if (!config.appUrl) {
    throw new Error("Missing required backend config: SHOPIFY_APP_URL");
  }

  let appUrl;
  try {
    appUrl = new URL(config.appUrl);
  } catch {
    throw new Error("Invalid SHOPIFY_APP_URL: expected an absolute HTTPS URL");
  }

  if (appUrl.protocol !== "https:") {
    throw new Error("Invalid SHOPIFY_APP_URL: expected an HTTPS URL");
  }

  if (!Number.isInteger(config.port) || config.port <= 0 || config.port > 65535) {
    throw new Error("Invalid PORT: expected a TCP port between 1 and 65535");
  }

  return config;
}

function requireConfig(config = getConfig()) {
  const missing = [];
  if (!config.apiKey) missing.push("SHOPIFY_API_KEY");
  if (!config.apiSecret) missing.push("SHOPIFY_API_SECRET");
  if (!config.appUrl) missing.push("SHOPIFY_APP_URL");

  if (missing.length > 0) {
    throw new Error(`Missing required Shopify config: ${missing.join(", ")}`);
  }

  requirePublicBackendConfig(config);

  if (!/^\d{4}-\d{2}$/.test(config.apiVersion)) {
    throw new Error("Invalid SHOPIFY_API_VERSION: expected format YYYY-MM");
  }

  return config;
}

module.exports = {
  ROOT_DIR,
  getConfig,
  requireConfig,
  requirePublicBackendConfig,
};
