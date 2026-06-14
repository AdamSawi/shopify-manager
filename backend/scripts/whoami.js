const { createAdminClientForShop } = require("../shopifyAdminClient");

async function main() {
  const shop = process.argv[2] || process.env.SHOPIFY_SHOP;
  if (!shop) {
    throw new Error("Usage: npm run admin:whoami -- your-shop.myshopify.com");
  }

  const client = createAdminClientForShop(shop);
  const json = await client.graphql(`#graphql
    query CurrentShop {
      shop {
        id
        name
        myshopifyDomain
      }
    }
  `);

  console.log(JSON.stringify(json.data.shop, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
