import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  type CallToolResult,
  type Prompt,
  type Resource,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";

export const DEFAULT_MCP_URL = "https://api.secblast.com/mcp";
export const PACKAGE_VERSION = "1.0.0";

export interface ToolCatalog {
  name: string;
  version: string;
  instructions: string;
  tools: Tool[];
  prompts: Prompt[];
  resources: Resource[];
  workflowResourceUri: string;
  workflowResourceText: string;
}

export interface UpstreamClient {
  listTools(): Promise<{ tools: Tool[] }>;
  callTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<CallToolResult>;
  listPrompts(): Promise<{ prompts: Prompt[] }>;
  getPrompt(params: { name: string; arguments?: Record<string, string> }): Promise<{
    description?: string;
    messages: Array<{ role: "user" | "assistant"; content: { type: "text"; text: string } }>;
  }>;
  listResources(): Promise<{ resources: Resource[] }>;
  readResource(params: { uri: string }): Promise<{
    contents: Array<{ uri: string; mimeType?: string; text: string }>;
  }>;
  close(): Promise<void>;
}

export interface BridgeConfig {
  /** SEC Blast API key (`sbk_...`). Required for live `tools/call` requests; optional for `initialize` and `tools/list`. */
  apiKey?: string;
  /** Remote Streamable HTTP MCP URL (default: `https://api.secblast.com/mcp`). */
  mcpUrl?: string;
  /** Optional custom upstream client factory (primarily for tests). */
  createUpstream?: (mcpUrl: string, apiKey: string) => Promise<UpstreamClient>;
  /** Optional custom catalog (defaults to bundled `catalog.json`). */
  catalog?: ToolCatalog;
}

let cachedCatalog: ToolCatalog | undefined;

export function loadCatalog(): ToolCatalog {
  if (cachedCatalog !== undefined) return cachedCatalog;
  const raw = readFileSync(new URL("./catalog.json", import.meta.url), "utf8");
  cachedCatalog = JSON.parse(raw) as ToolCatalog;
  return cachedCatalog;
}

async function defaultCreateUpstream(mcpUrl: string, apiKey: string): Promise<UpstreamClient> {
  const client = new Client({ name: "secblast-mcp-stdio", version: PACKAGE_VERSION });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    },
  });
  await client.connect(transport);
  return {
    listTools: () => client.listTools(),
    callTool: async (params) => (await client.callTool(params)) as CallToolResult,
    listPrompts: () => client.listPrompts(),
    getPrompt: async (params) =>
      (await client.getPrompt(params)) as {
        description?: string;
        messages: Array<{ role: "user" | "assistant"; content: { type: "text"; text: string } }>;
      },
    listResources: () => client.listResources(),
    readResource: async (params) =>
      (await client.readResource(params)) as {
        contents: Array<{ uri: string; mimeType?: string; text: string }>;
      },
    close: () => client.close(),
  };
}

function missingKeyMessage(): string {
  return (
    "SECBLAST_API_KEY is required to run SEC Blast tools over stdio. " +
    "Create a free API key at https://www.secblast.com/dashboard/keys (1,000 requests/month, no card required) " +
    "and pass it as SECBLAST_API_KEY in your MCP client config, or connect directly to the hosted OAuth 2.1 " +
    `remote MCP server at ${DEFAULT_MCP_URL}.`
  );
}

function formatUpstreamError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/401|unauthorized|invalid_token/i.test(msg)) {
    return (
      `SEC Blast rejected the API key (${msg}). ` +
      "Check SECBLAST_API_KEY at https://www.secblast.com/dashboard/keys."
    );
  }
  return `SEC Blast upstream error: ${msg}`;
}

export function createStdioBridgeServer(config: BridgeConfig = {}): {
  server: Server;
  close: () => Promise<void>;
} {
  const catalog = config.catalog ?? loadCatalog();
  const mcpUrl = (config.mcpUrl ?? DEFAULT_MCP_URL).trim();
  const apiKey = config.apiKey?.trim() ?? "";
  const factory = config.createUpstream ?? defaultCreateUpstream;

  let upstreamPromise: Promise<UpstreamClient> | null = null;

  const getUpstream = async (): Promise<UpstreamClient> => {
    if (upstreamPromise === null) {
      upstreamPromise = factory(mcpUrl, apiKey).catch((err) => {
        upstreamPromise = null;
        throw err;
      });
    }
    return upstreamPromise;
  };

  const resetUpstream = async (): Promise<void> => {
    const pending = upstreamPromise;
    upstreamPromise = null;
    if (pending !== null) {
      try {
        const client = await pending;
        await client.close();
      } catch {
        // Ignore cleanup errors on broken sessions.
      }
    }
  };

  const server = new Server(
    { name: catalog.name, version: catalog.version },
    {
      instructions: catalog.instructions,
      capabilities: {
        tools: {},
        prompts: {},
        resources: {},
      },
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    if (apiKey !== "") {
      try {
        const client = await getUpstream();
        return await client.listTools();
      } catch {
        await resetUpstream();
      }
    }
    return { tools: catalog.tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    if (apiKey === "") {
      return {
        isError: true,
        content: [{ type: "text", text: missingKeyMessage() }],
      };
    }
    const callArgs = (req.params.arguments ?? {}) as Record<string, unknown>;
    try {
      const client = await getUpstream();
      return await client.callTool({ name: req.params.name, arguments: callArgs });
    } catch (err) {
      await resetUpstream();
      return {
        isError: true,
        content: [{ type: "text", text: formatUpstreamError(err) }],
      };
    }
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => {
    if (apiKey !== "") {
      try {
        const client = await getUpstream();
        return await client.listPrompts();
      } catch {
        await resetUpstream();
      }
    }
    return { prompts: catalog.prompts };
  });

  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    if (apiKey !== "") {
      try {
        const client = await getUpstream();
        return await client.getPrompt({
          name: req.params.name,
          arguments: req.params.arguments,
        });
      } catch {
        await resetUpstream();
      }
    }
    const prompt = catalog.prompts.find((p) => p.name === req.params.name);
    if (prompt === undefined) {
      throw new Error(`Unknown prompt: ${req.params.name}`);
    }
    const company = req.params.arguments?.company;
    const suffix = company ? ` Target company: ${company}.` : "";
    return {
      description: prompt.description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `${prompt.title ?? prompt.name}: ${prompt.description ?? ""}${suffix} Set SECBLAST_API_KEY to fetch the full live workflow guide and run SEC Blast tools.`,
          },
        },
      ],
    };
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    if (apiKey !== "") {
      try {
        const client = await getUpstream();
        return await client.listResources();
      } catch {
        await resetUpstream();
      }
    }
    return { resources: catalog.resources };
  });

  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    if (apiKey !== "") {
      try {
        const client = await getUpstream();
        return await client.readResource({ uri: req.params.uri });
      } catch {
        await resetUpstream();
      }
    }
    if (req.params.uri === catalog.workflowResourceUri) {
      return {
        contents: [
          {
            uri: catalog.workflowResourceUri,
            mimeType: "text/markdown",
            text: catalog.workflowResourceText,
          },
        ],
      };
    }
    throw new Error(`Unknown resource: ${req.params.uri}`);
  });

  return {
    server,
    close: async () => {
      await resetUpstream();
      await server.close();
    },
  };
}
