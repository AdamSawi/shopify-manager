const fs = require("node:fs");
const path = require("node:path");

function normalizeShop(shop) {
  return String(shop || "").trim().toLowerCase();
}

class FileSessionStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  readAll() {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return {};
      if (error instanceof SyntaxError) {
        throw new Error(`Invalid Shopify session store JSON at ${this.filePath}`);
      }
      throw error;
    }
  }

  writeAll(sessions) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(sessions, null, 2)}\n`);
  }

  save(session) {
    const shop = normalizeShop(session.shop);
    if (!shop) throw new Error("Cannot save a session without a shop");

    const sessions = this.readAll();
    sessions[shop] = {
      shop,
      accessToken: session.accessToken,
      scope: session.scope || "",
      isOnline: Boolean(session.isOnline),
      installedAt: session.installedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.writeAll(sessions);
    return sessions[shop];
  }

  load(shop) {
    return this.readAll()[normalizeShop(shop)] || null;
  }

  listShops() {
    return Object.keys(this.readAll()).sort();
  }

  delete(shop) {
    const normalizedShop = normalizeShop(shop);
    if (!normalizedShop) return false;

    const sessions = this.readAll();
    if (!Object.prototype.hasOwnProperty.call(sessions, normalizedShop)) {
      return false;
    }

    delete sessions[normalizedShop];
    this.writeAll(sessions);
    return true;
  }
}

module.exports = {
  FileSessionStore,
};
