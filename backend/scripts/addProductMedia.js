const fs = require("node:fs");
const path = require("node:path");
const { getConfig } = require("../config");
const { buildPublicMediaUrl, isSafeMediaName } = require("../mediaServer");
const { createAdminClientForShop } = require("../shopifyAdminClient");

function parseArgs(argv) {
  const options = {
    dryRun: false,
    alt: "",
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    switch (arg) {
      case "--shop":
        options.shop = next;
        index += 1;
        break;
      case "--product":
      case "--product-id":
        options.productId = next;
        index += 1;
        break;
      case "--file":
      case "--filename":
        options.filename = next;
        index += 1;
        break;
      case "--alt":
        options.alt = next || "";
        index += 1;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function usage() {
  return [
    "Usage: npm run admin:add-product-media -- --shop your-shop.myshopify.com --product gid://shopify/Product/123 --file test-product.png [--alt \"Alt text\"] [--dry-run]",
    "",
    "The file must already exist in PUBLIC_MEDIA_DIR (default: backend/public/media).",
  ].join("\n");
}

function validateOptions(options, config) {
  if (!options.shop || !options.productId || !options.filename) {
    throw new Error(usage());
  }

  if (!isSafeMediaName(options.filename)) {
    throw new Error(`Unsupported or unsafe media filename: ${options.filename}`);
  }

  const filePath = path.join(config.publicMediaDir, options.filename);
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Missing media file in PUBLIC_MEDIA_DIR: ${filePath}`);
    }
    throw error;
  }

  if (!stat.isFile()) {
    throw new Error(`Media path is not a file: ${filePath}`);
  }

  return {
    ...options,
    filePath,
    mediaUrl: buildPublicMediaUrl(options.filename, config),
  };
}

async function main() {
  const config = getConfig();
  const options = validateOptions(parseArgs(process.argv.slice(2)), config);

  const payload = {
    productId: options.productId,
    media: [
      {
        mediaContentType: "IMAGE",
        originalSource: options.mediaUrl,
        ...(options.alt ? { alt: options.alt } : {}),
      },
    ],
  };

  if (options.dryRun) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          shop: options.shop,
          file: options.filename,
          filePath: options.filePath,
          mediaUrl: options.mediaUrl,
          payload,
        },
        null,
        2,
      ),
    );
    return;
  }

  const client = createAdminClientForShop(options.shop, config);
  const result = await client.graphql(
    `#graphql
      mutation AddProductMedia($productId: ID!, $media: [CreateMediaInput!]!) {
        productCreateMedia(productId: $productId, media: $media) {
          media {
            id
            alt
            mediaContentType
            status
            preview {
              status
            }
          }
          mediaUserErrors {
            field
            message
          }
        }
      }
    `,
    payload,
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun: false,
        shop: options.shop,
        file: options.filename,
        filePath: options.filePath,
        mediaUrl: options.mediaUrl,
        result: result.data.productCreateMedia,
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
