/** @jest-environment node */
export {};

const mockPrefs = new Map<string, string>();
const mockNet: { HTTPRequest: any } = { HTTPRequest: () => undefined };

jest.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mockPrefs.has(key) ? mockPrefs.get(key) : null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      mockPrefs.set(key, value);
    },
    remove: async ({ key }: { key: string }) => {
      mockPrefs.delete(key);
    },
  },
}));
jest.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
jest.mock("@bdxi/beldex-net-service-utils", () => mockNet);

type Reply = { status: number; body?: unknown };

// Fake transport: answers per host, records every URL requested.
function transport(replies: Record<string, Reply>, calls: string[]) {
  return (options: { url: string }, cb: (e: unknown, res: { statusCode: number }, body: unknown) => void) => {
    calls.push(options.url);
    const host = new URL(options.url).host;
    const reply = replies[host] ?? { status: 0 };
    setImmediate(() => cb(null, { statusCode: reply.status }, reply.body ?? {}));
  };
}

function load() {
  let api: any;
  jest.isolateModules(() => {
    const runtimeConfig = require("../../services/runtimeConfig");
    const patch = require("../patchBeldexNetServiceUtils").default;
    mockNet.HTTPRequest = () => undefined;
    patch();
    api = { runtimeConfig, request: mockNet.HTTPRequest };
  });
  return api;
}

function call(request: any, mod: any, authority: string) {
  return new Promise<{ err: any; data: any }>((resolve) =>
    request(mod, authority, "get_address_info", { address: "a", view_key: "v" }, (err: any, data: any) =>
      resolve({ err, data })
    )
  );
}

const PRIMARY = "primary.example";
const RELAY = "relay.example";

beforeEach(() => {
  mockPrefs.clear();
  process.env.SERVER_URL = PRIMARY;
  process.env.NETTYPE = "0";
  process.env.FALLBACK_RELAY_URL = `https://${RELAY}`;
});

describe("relay URL rules", () => {
  test("https relays are accepted, plain http only on this device", () => {
    const { runtimeConfig } = load();
    expect(runtimeConfig.isAcceptableRelayUrl("https://relay.example")).toBe(true);
    expect(runtimeConfig.isAcceptableRelayUrl("http://relay.example")).toBe(false);
    expect(runtimeConfig.isAcceptableRelayUrl("http://127.0.0.1:8080")).toBe(true);
    expect(runtimeConfig.isAcceptableRelayUrl("http://localhost:8080/")).toBe(true);
    expect(runtimeConfig.isAcceptableRelayUrl("relay.example")).toBe(false);
  });

  test("the built-in relay is dropped once the user picks their own server", async () => {
    const { runtimeConfig } = load();
    await runtimeConfig.loadRuntimeConfig();
    expect(runtimeConfig.getRelayUrl()).toBe(`https://${RELAY}`);
    await runtimeConfig.saveServerConfig("my-own-lws.example", 0);
    expect(runtimeConfig.getRelayUrl()).toBe("");
    // ...but a relay the user typed themselves is honoured.
    await runtimeConfig.saveRelayUrl("https://my-relay.example/");
    expect(runtimeConfig.getRelayUrl()).toBe("https://my-relay.example");
  });

  test("an http relay saved by an older version is ignored", async () => {
    mockPrefs.set("beldex_relay_url", "http://relay.example");
    const { runtimeConfig } = load();
    await runtimeConfig.loadRuntimeConfig();
    expect(runtimeConfig.getRelayUrl()).toBe("");
  });
});

describe("failover", () => {
  test("an unreachable primary falls back to the relay", async () => {
    const { runtimeConfig, request } = load();
    await runtimeConfig.loadRuntimeConfig();
    const calls: string[] = [];
    const mod = transport({ [PRIMARY]: { status: 0 }, [RELAY]: { status: 200, body: { ok: 1 } } }, calls);
    const { err, data } = await call(request, mod, `${PRIMARY}/`);
    expect(err).toBeNull();
    expect(data).toEqual({ ok: 1 });
    expect(calls.map((u) => new URL(u).host)).toEqual([PRIMARY, RELAY]);

    // Relay answered, so the next request goes to it directly.
    await call(request, mod, `${PRIMARY}/`);
    expect(new URL(calls[2]).host).toBe(RELAY);
    expect(calls).toHaveLength(3);
  });

  test("an HTTP error from the primary is NOT retried through the relay", async () => {
    const { runtimeConfig, request } = load();
    await runtimeConfig.loadRuntimeConfig();
    const calls: string[] = [];
    const mod = transport({ [PRIMARY]: { status: 500 }, [RELAY]: { status: 200 } }, calls);
    const { err } = await call(request, mod, `${PRIMARY}/`);
    expect(err).toBeTruthy();
    expect(calls.map((u) => new URL(u).host)).toEqual([PRIMARY]);
  });

  test("a relay that is down too is not preferred afterwards", async () => {
    const { runtimeConfig, request } = load();
    await runtimeConfig.loadRuntimeConfig();
    const calls: string[] = [];
    const mod = transport({ [PRIMARY]: { status: 0 }, [RELAY]: { status: 0 } }, calls);
    const first = await call(request, mod, `${PRIMARY}/`);
    expect(first.err).toBeTruthy();
    await call(request, mod, `${PRIMARY}/`);
    expect(calls.map((u) => new URL(u).host)).toEqual([PRIMARY, RELAY, PRIMARY, RELAY]);
  });

  test("with a custom server, nothing is sent to the built-in relay", async () => {
    mockPrefs.set("beldex_custom_server_url", "my-own-lws.example");
    mockPrefs.set("beldex_custom_nettype", "0");
    const { runtimeConfig, request } = load();
    await runtimeConfig.loadRuntimeConfig();
    const calls: string[] = [];
    const mod = transport({ "my-own-lws.example": { status: 0 }, [RELAY]: { status: 200 } }, calls);
    const { err } = await call(request, mod, "my-own-lws.example/");
    expect(err).toBeTruthy();
    expect(calls.map((u) => new URL(u).host)).toEqual(["my-own-lws.example"]);
  });
});
