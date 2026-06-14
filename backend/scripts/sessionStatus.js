const { getStoredSessionForShop } = require("../shopifyAdminClient");

async function main() {
  const shop = process.argv[2] || process.env.SHOPIFY_SHOP;
  if (!shop) {
    throw new Error("Usage: npm run admin:session -- your-shop.myshopify.com");
  }

  const session = getStoredSessionForShop(shop);
  console.log(
    JSON.stringify(
      {
        shop: session.shop,
        scope: session.scope || "",
        isOnline: Boolean(session.isOnline),
        hasAccessToken: Boolean(session.accessToken),
        installedAt: session.installedAt || null,
        updatedAt: session.updatedAt || null,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
