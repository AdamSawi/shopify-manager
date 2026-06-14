const { FileSessionStore } = require("./session/fileSessionStore");
const { getConfig } = require("./config");
const { normalizeShop } = require("./oauth");

function createSessionStore(config = getConfig()) {
  return new FileSessionStore(config.sessionStorePath);
}

function createAdminClient({ shop, accessToken, apiVersion }) {
  if (!shop) throw new Error("Missing shop");
  if (!accessToken) throw new Error("Missing Admin API access token");

  const endpoint = `https://${shop}/admin/api/${apiVersion}/graphql.json`;

  return {
    async graphql(query, variables = {}) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": accessToken,
        },
        body: JSON.stringify({ query, variables }),
      });

      let json;
      try {
        json = await response.json();
      } catch {
        throw new Error(`Shopify Admin API request failed: HTTP ${response.status}`);
      }

      if (!response.ok || json.errors) {
        const details = JSON.stringify(json.errors || json, null, 2);
        throw new Error(`Shopify Admin API request failed: ${details}`);
      }

      return json;
    },
  };
}

function getStoredSessionForShop(shop, config = getConfig()) {
  const normalizedShop = normalizeShop(shop);
  const store = createSessionStore(config);
  const session = store.load(normalizedShop);
  if (!session) {
    throw new Error(`No stored Shopify session for ${normalizedShop}`);
  }

  return session;
}

function createAdminClientForShop(shop, config = getConfig()) {
  const session = getStoredSessionForShop(shop, config);

  if (!session.accessToken) {
    throw new Error(`Stored Shopify session for ${session.shop} is missing an access token`);
  }

  return createAdminClient({
    shop: session.shop,
    accessToken: session.accessToken,
    apiVersion: config.apiVersion,
  });
}

module.exports = {
  createAdminClient,
  createAdminClientForShop,
  createSessionStore,
  getStoredSessionForShop,
};
