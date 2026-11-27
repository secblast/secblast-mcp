import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { createStdioBridgeServer, loadCatalog, type UpstreamClient } from "../src/index.js";

async function connectBridge(opts: Parameters<typeof createStdioBridgeServer>[0] = {}) {
  const bridge = createStdioBridgeServer(opts);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await bridge.server.connect(serverTransport);
  await client.connect(clientTransport);
  return {
    client,
    cleanup: async () => {
      await client.close();
      await bridge.close();
    },
  };
}

describe("@secblast/mcp stdio bridge", () => {
  it("supports keyless initialize, tools/list, prompts/list, and resources/read for sandbox inspection", async () => {
    const catalog = loadCatalog();
    const { client, cleanup } = await connectBridge();
    try {
      const { tools } = await client.listTools();
      expect(tools.length).toBe(catalog.tools.length);
      expect(tools.length).toBeGreaterThanOrEqual(17);
      expect(tools.some((t) => t.name === "sec_find_company")).toBe(true);
      expect(tools.some((t) => t.name === "sec_get_financials")).toBe(true);
      expect(tools.every((t) => typeof t.description === "string" && t.description.length > 20)).toBe(true);
      expect(tools.find((t) => t.name === "sec_find_company")?.annotations?.readOnlyHint).toBe(true);

      const { prompts } = await client.listPrompts();
      expect(prompts.length).toBe(catalog.prompts.length);
      expect(prompts.length).toBeGreaterThanOrEqual(10);

      const { resources } = await client.listResources();
      expect(resources.some((r) => r.uri === "sec-blast://workflows")).toBe(true);

      const workflowRes = await client.readResource({ uri: "sec-blast://workflows" });
      const first = workflowRes.contents[0];
      expect(first && "text" in first && first.text.length).toBeGreaterThan(200);
    } finally {
      await cleanup();
    }
  });

  it("returns an actionable error on tools/call when SECBLAST_API_KEY is unset", async () => {
    const { client, cleanup } = await connectBridge();
    try {
      const res = await client.callTool({ name: "sec_find_company", arguments: { ticker: "AAPL" } });
      expect(res.isError).toBe(true);
      const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      expect(text).toContain("SECBLAST_API_KEY");
      expect(text).toContain("https://www.secblast.com/dashboard/keys");
      expect(text).toContain("https://api.secblast.com/mcp");
    } finally {
      await cleanup();
    }
  });

  it("forwards tools/call to the upstream remote MCP server when SECBLAST_API_KEY is set", async () => {
    const calls: Array<{ url: string; key: string; name: string; args: Record<string, unknown> }> = [];
    const createUpstream = async (mcpUrl: string, apiKey: string): Promise<UpstreamClient> => ({
      listTools: async () => ({ tools: loadCatalog().tools }),
      callTool: async ({ name, arguments: args = {} }) => {
        calls.push({ url: mcpUrl, key: apiKey, name, args });
        return {
          content: [{ type: "text", text: `mocked:${name}:${String(args.ticker ?? "")}` }],
        };
      },
      listPrompts: async () => ({ prompts: loadCatalog().prompts }),
      getPrompt: async () => ({
        messages: [{ role: "user", content: { type: "text", text: "live prompt" } }],
      }),
      listResources: async () => ({ resources: loadCatalog().resources }),
      readResource: async ({ uri }) => ({
        contents: [{ uri, mimeType: "text/markdown", text: "live workflows" }],
      }),
      close: async () => {},
    });

    const { client, cleanup } = await connectBridge({
      apiKey: "sbk_test_key",
      mcpUrl: "https://api.secblast.com/mcp",
      createUpstream,
    });
    try {
      const res = await client.callTool({ name: "sec_find_company", arguments: { ticker: "AAPL" } });
      expect(res.isError).not.toBe(true);
      const text = (res.content as Array<{ type: string; text: string }>)[0]?.text;
      expect(text).toBe("mocked:sec_find_company:AAPL");
      expect(calls).toEqual([
        { url: "https://api.secblast.com/mcp", key: "sbk_test_key", name: "sec_find_company", args: { ticker: "AAPL" } },
      ]);
    } finally {
      await cleanup();
    }
  });

  it("formats upstream 401 failures clearly without crashing", async () => {
    const createUpstream = async (): Promise<UpstreamClient> => ({
      listTools: async () => ({ tools: loadCatalog().tools }),
      callTool: async () => {
        throw new Error("HTTP 401 Unauthorized");
      },
      listPrompts: async () => ({ prompts: loadCatalog().prompts }),
      getPrompt: async () => ({ messages: [] }),
      listResources: async () => ({ resources: loadCatalog().resources }),
      readResource: async () => ({ contents: [] }),
      close: async () => {},
    });

    const { client, cleanup } = await connectBridge({ apiKey: "sbk_bad", createUpstream });
    try {
      const res = await client.callTool({ name: "sec_find_company", arguments: { ticker: "AAPL" } });
      expect(res.isError).toBe(true);
      const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      expect(text).toContain("rejected the API key");
      expect(text).toContain("https://www.secblast.com/dashboard/keys");
    } finally {
      await cleanup();
    }
  });

  it("proxies real StreamableHTTPClientTransport requests with Bearer auth against a stateless HTTP MCP server", async () => {
    const seenAuth: string[] = [];
    const httpServer = http.createServer(async (req, res) => {
      const auth = req.headers.authorization ?? "";
      seenAuth.push(auth);
      if (auth !== "Bearer sbk_live_sim") {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized", error_description: "Invalid key" }));
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = Buffer.concat(chunks);
      const upstream = new McpServer({ name: "sec-blast", version: "1.0.0" });
      upstream.registerTool(
        "sec_find_company",
        { description: "Find company", inputSchema: { ticker: z.string() } },
        async ({ ticker }) => ({
          content: [{ type: "text", text: `cik=0000320193 ticker=${ticker}` }],
        }),
      );
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await upstream.connect(transport);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      }
      const webReq = new Request(`http://127.0.0.1/mcp`, {
        method: req.method,
        headers,
        body: req.method === "POST" ? body : undefined,
      });
      const webRes = await transport.handleRequest(webReq);
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      res.end(Buffer.from(await webRes.arrayBuffer()));
      await transport.close();
      await upstream.close();
    });

    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const { port } = httpServer.address() as AddressInfo;
    const mcpUrl = `http://127.0.0.1:${port}/mcp`;

    const { client, cleanup } = await connectBridge({ apiKey: "sbk_live_sim", mcpUrl });
    try {
      const res = await client.callTool({ name: "sec_find_company", arguments: { ticker: "AAPL" } });
      expect(res.isError).not.toBe(true);
      const text = (res.content as Array<{ type: string; text: string }>)[0]?.text;
      expect(text).toBe("cik=0000320193 ticker=AAPL");
      expect(seenAuth.length).toBeGreaterThanOrEqual(2);
      expect(seenAuth.every((h) => h === "Bearer sbk_live_sim")).toBe(true);
    } finally {
      await cleanup();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });
});
