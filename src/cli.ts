#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createStdioBridgeServer, DEFAULT_MCP_URL, PACKAGE_VERSION } from "./index.js";

function parseArgs(argv: readonly string[]): {
  help: boolean;
  version: boolean;
  apiKey?: string;
  mcpUrl?: string;
} {
  let help = false;
  let version = false;
  let apiKey: string | undefined;
  let mcpUrl: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--version" || arg === "-v") version = true;
    else if (arg === "--api-key" && i + 1 < argv.length) apiKey = argv[++i];
    else if (arg === "--url" && i + 1 < argv.length) mcpUrl = argv[++i];
  }
  return { help, version, apiKey, mcpUrl };
}

const args = parseArgs(process.argv.slice(2));

if (args.version) {
  process.stdout.write(`@secblast/mcp ${PACKAGE_VERSION}\n`);
  process.exit(0);
}

if (args.help) {
  process.stdout.write(
    [
      `@secblast/mcp ${PACKAGE_VERSION} — Stdio MCP bridge for SEC Blast (${DEFAULT_MCP_URL})`,
      "",
      "Usage:",
      "  SECBLAST_API_KEY=sbk_... npx -y @secblast/mcp",
      "",
      "Options:",
      "  --api-key <key>   SEC Blast API key (defaults to $SECBLAST_API_KEY)",
      `  --url <url>       Remote MCP endpoint (defaults to $SECBLAST_MCP_URL or ${DEFAULT_MCP_URL})`,
      "  -v, --version     Print version",
      "  -h, --help        Show this help",
      "",
      "Get a free API key at https://www.secblast.com/dashboard/keys",
      `Or connect directly with OAuth 2.1 at ${DEFAULT_MCP_URL}`,
      "",
    ].join("\n"),
  );
  process.exit(0);
}

const { server, close } = createStdioBridgeServer({
  apiKey: args.apiKey ?? process.env.SECBLAST_API_KEY,
  mcpUrl: args.mcpUrl ?? process.env.SECBLAST_MCP_URL ?? DEFAULT_MCP_URL,
});

const transport = new StdioServerTransport();
await server.connect(transport);

const shutdown = async () => {
  await close();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
