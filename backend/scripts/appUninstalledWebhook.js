const { getConfig, requireConfig } = require("../config");
const { createAdminClientForShop } = require("../shopifyAdminClient");

const TOPIC = "APP_UNINSTALLED";
const DEFAULT_LIMIT = 10;

function usage() {
  return [
    "Usage: npm run admin:app-uninstalled-webhook -- --shop your-shop.myshopify.com --action list",
    "       npm run admin:app-uninstalled-webhook -- --shop your-shop.myshopify.com --action create [--uri https://.../api/webhooks/app-uninstalled] [--dry-run]",
    "       npm run admin:app-uninstalled-webhook -- --shop your-shop.myshopify.com --action update --id gid://shopify/WebhookSubscription/123 [--uri https://.../api/webhooks/app-uninstalled] [--dry-run]",
    "",
    "If --uri is omitted, the script uses SHOPIFY_APP_URL + /api/webhooks/app-uninstalled.",
  ].join("\n");
}

function parseArgs(argv) {
  const options = {
    action: "list",
    dryRun: false,
    limit: DEFAULT_LIMIT,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    switch (arg) {
      case "--shop":
        options.shop = next;
        index += 1;
        break;
      case "--action":
        options.action = next;
        index += 1;
        break;
      case "--id":
        options.id = next;
        index += 1;
        break;
      case "--uri":
      case "--url":
        options.uri = next;
        index += 1;
        break;
      case "--limit":
        options.limit = Number(next);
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

function buildDefaultWebhookUri(config) {
  return new URL("/api/webhooks/app-uninstalled", config.appUrl).toString();
}

function validateUri(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("Invalid webhook URI: expected an absolute HTTPS URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Invalid webhook URI: expected an HTTPS URL");
  }

  return parsed.toString();
}

function validateOptions(options, config) {
  if (!options.shop) {
    throw new Error(usage());
  }

  if (!["list", "create", "update"].includes(options.action)) {
    throw new Error(`Unsupported action: ${options.action}`);
  }

  if (!Number.isInteger(options.limit) || options.limit <= 0 || options.limit > 100) {
    throw new Error("Invalid --limit: expected an integer between 1 and 100");
  }

  if (options.action === "update" && !options.id) {
    throw new Error("Missing --id for update action");
  }

  const uri =
    options.action === "list" && !options.uri
      ? undefined
      : validateUri(options.uri || buildDefaultWebhookUri(config));

  return {
    ...options,
    uri,
  };
}

function simplifySubscriptions(edges = []) {
  return edges.map(({ node }) => ({
    id: node.id,
    topic: node.topic,
    uri: node.uri,
  }));
}

function assertNoUserErrors(action, userErrors) {
  if (!userErrors || userErrors.length === 0) return;
  throw new Error(
    `Shopify webhook ${action} failed: ${userErrors
      .map((error) => `${(error.field || []).join(".") || "unknown"}: ${error.message}`)
      .join("; ")}`,
  );
}

async function listSubscriptions(client, limit) {
  const json = await client.graphql(
    `#graphql
      query AppUninstalledWebhookSubscriptions($limit: Int!) {
        webhookSubscriptions(first: $limit, topics: APP_UNINSTALLED) {
          edges {
            node {
              id
              topic
              uri
            }
          }
        }
      }
    `,
    { limit },
  );

  return simplifySubscriptions(json.data.webhookSubscriptions.edges);
}

async function createSubscription(client, uri) {
  const json = await client.graphql(
    `#graphql
      mutation CreateAppUninstalledWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
          webhookSubscription {
            id
            topic
            uri
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      topic: TOPIC,
      webhookSubscription: { uri },
    },
  );

  const payload = json.data.webhookSubscriptionCreate;
  assertNoUserErrors("create", payload.userErrors);
  return payload.webhookSubscription;
}

async function updateSubscription(client, id, uri) {
  const json = await client.graphql(
    `#graphql
      mutation UpdateAppUninstalledWebhook($id: ID!, $webhookSubscription: WebhookSubscriptionInput!) {
        webhookSubscriptionUpdate(id: $id, webhookSubscription: $webhookSubscription) {
          webhookSubscription {
            id
            topic
            uri
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      id,
      webhookSubscription: { uri },
    },
  );

  const payload = json.data.webhookSubscriptionUpdate;
  assertNoUserErrors("update", payload.userErrors);
  return payload.webhookSubscription;
}

async function run(options, { clientFactory = createAdminClientForShop, config = getConfig() } = {}) {
  const validated = validateOptions(options, requireConfig(config));

  if (validated.dryRun && validated.action !== "list") {
    return {
      ok: true,
      dryRun: true,
      action: validated.action,
      shop: validated.shop,
      topic: TOPIC,
      id: validated.id,
      uri: validated.uri,
    };
  }

  const client = clientFactory(validated.shop, config);

  if (validated.action === "list") {
    return {
      ok: true,
      dryRun: false,
      action: "list",
      shop: validated.shop,
      topic: TOPIC,
      subscriptions: await listSubscriptions(client, validated.limit),
    };
  }

  const subscription =
    validated.action === "create"
      ? await createSubscription(client, validated.uri)
      : await updateSubscription(client, validated.id, validated.uri);

  return {
    ok: true,
    dryRun: false,
    action: validated.action,
    shop: validated.shop,
    topic: TOPIC,
    subscription,
  };
}

async function main() {
  const result = await run(parseArgs(process.argv.slice(2)));
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {
  TOPIC,
  buildDefaultWebhookUri,
  createSubscription,
  listSubscriptions,
  parseArgs,
  run,
  updateSubscription,
  usage,
  validateOptions,
};
