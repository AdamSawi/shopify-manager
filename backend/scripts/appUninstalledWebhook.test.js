const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildDefaultWebhookUri,
  parseArgs,
  run,
  validateOptions,
} = require("./appUninstalledWebhook");

function makeConfig() {
  return {
    apiKey: "test-key",
    apiSecret: "test-secret",
    appUrl: "https://backend.example.test",
    apiVersion: "2026-07",
    scopes: "write_products",
    port: 3000,
    sessionStorePath: "/tmp/shopify-manager-test-sessions.json",
    publicMediaDir: "/tmp/shopify-manager-test-media",
  };
}

function makeClient(responses, calls) {
  return {
    async graphql(query, variables) {
      calls.push({ query, variables });
      return responses.shift();
    },
  };
}

test("app uninstalled webhook script builds default backend URI", () => {
  assert.equal(
    buildDefaultWebhookUri(makeConfig()),
    "https://backend.example.test/api/webhooks/app-uninstalled",
  );
});

test("app uninstalled webhook script parses and validates update options", () => {
  const options = validateOptions(
    parseArgs([
      "--shop",
      "example-shop.myshopify.com",
      "--action",
      "update",
      "--id",
      "gid://shopify/WebhookSubscription/123",
      "--dry-run",
    ]),
    makeConfig(),
  );

  assert.deepEqual(options, {
    action: "update",
    dryRun: true,
    id: "gid://shopify/WebhookSubscription/123",
    limit: 10,
    shop: "example-shop.myshopify.com",
    uri: "https://backend.example.test/api/webhooks/app-uninstalled",
  });
});

test("app uninstalled webhook script rejects update without id", () => {
  assert.throws(
    () =>
      validateOptions(
        parseArgs(["--shop", "example-shop.myshopify.com", "--action", "update"]),
        makeConfig(),
      ),
    /Missing --id/,
  );
});

test("app uninstalled webhook script dry-run does not create Admin client", async () => {
  const result = await run(
    parseArgs(["--shop", "example-shop.myshopify.com", "--action", "create", "--dry-run"]),
    {
      config: makeConfig(),
      clientFactory() {
        throw new Error("client should not be created during dry-run");
      },
    },
  );

  assert.deepEqual(result, {
    ok: true,
    dryRun: true,
    action: "create",
    shop: "example-shop.myshopify.com",
    topic: "APP_UNINSTALLED",
    id: undefined,
    uri: "https://backend.example.test/api/webhooks/app-uninstalled",
  });
});

test("app uninstalled webhook script lists APP_UNINSTALLED subscriptions", async () => {
  const calls = [];
  const client = makeClient(
    [
      {
        data: {
          webhookSubscriptions: {
            edges: [
              {
                node: {
                  id: "gid://shopify/WebhookSubscription/123",
                  topic: "APP_UNINSTALLED",
                  uri: "https://old.example.test/webhook",
                },
              },
            ],
          },
        },
      },
    ],
    calls,
  );

  const result = await run(parseArgs(["--shop", "example-shop.myshopify.com"]), {
    config: makeConfig(),
    clientFactory() {
      return client;
    },
  });

  assert.equal(calls.length, 1);
  assert.match(calls[0].query, /topics: APP_UNINSTALLED/);
  assert.deepEqual(calls[0].variables, { limit: 10 });
  assert.deepEqual(result.subscriptions, [
    {
      id: "gid://shopify/WebhookSubscription/123",
      topic: "APP_UNINSTALLED",
      uri: "https://old.example.test/webhook",
    },
  ]);
});

test("app uninstalled webhook script creates a subscription", async () => {
  const calls = [];
  const client = makeClient(
    [
      {
        data: {
          webhookSubscriptionCreate: {
            webhookSubscription: {
              id: "gid://shopify/WebhookSubscription/456",
              topic: "APP_UNINSTALLED",
              uri: "https://backend.example.test/api/webhooks/app-uninstalled",
            },
            userErrors: [],
          },
        },
      },
    ],
    calls,
  );

  const result = await run(
    parseArgs(["--shop", "example-shop.myshopify.com", "--action", "create"]),
    {
      config: makeConfig(),
      clientFactory() {
        return client;
      },
    },
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].variables.topic, "APP_UNINSTALLED");
  assert.deepEqual(calls[0].variables.webhookSubscription, {
    uri: "https://backend.example.test/api/webhooks/app-uninstalled",
  });
  assert.equal(result.subscription.id, "gid://shopify/WebhookSubscription/456");
});

test("app uninstalled webhook script surfaces Shopify user errors", async () => {
  const client = makeClient(
    [
      {
        data: {
          webhookSubscriptionCreate: {
            webhookSubscription: null,
            userErrors: [{ field: ["webhookSubscription", "uri"], message: "is invalid" }],
          },
        },
      },
    ],
    [],
  );

  await assert.rejects(
    () =>
      run(parseArgs(["--shop", "example-shop.myshopify.com", "--action", "create"]), {
        config: makeConfig(),
        clientFactory() {
          return client;
        },
      }),
    /webhookSubscription.uri: is invalid/,
  );
});
