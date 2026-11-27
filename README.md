# SEC Blast MCP Server (`@secblast/mcp`)

[![SEC Blast MCP connector](https://glama.ai/mcp/connectors/com.secblast/sec-blast/badges/score.svg)](https://glama.ai/mcp/connectors/com.secblast/sec-blast)

Model Context Protocol (MCP) server for U.S. **SEC EDGAR** filings from 1993 to today (**18M+ filings** and **95M+ documents**). Connect Claude, ChatGPT, Cursor, VS Code, or any stdio/HTTP MCP client directly to SEC Blast with exact SEC accession-number citations.

- **Hosted Remote MCP (recommended — zero install, OAuth 2.1):** `https://api.secblast.com/mcp`
- **Local Stdio Bridge (`npm`):** `npx -y @secblast/mcp` (forwards over Streamable HTTP using `SECBLAST_API_KEY`)
- **Official MCP Registry ID:** `com.secblast/sec-blast` (`v1.0.0`)
- **Research Portal (web terminal):** [portal.secblast.com](https://portal.secblast.com) ([overview](https://www.secblast.com/research-portal))
- **Setup guide:** [www.secblast.com/docs/mcp](https://www.secblast.com/docs/mcp)
- **Pricing:** Free plan includes 1,000 requests/month with no card required ([pricing](https://www.secblast.com/pricing))

---

## Option 1: Hosted Remote MCP Server (Zero Install, OAuth 2.1)

For **Claude Code**, **Claude (Web & Desktop)**, **ChatGPT**, **Cursor**, and **VS Code**, connect directly to `https://api.secblast.com/mcp`:

### Claude Code
```bash
claude mcp add --transport http secblast https://api.secblast.com/mcp
```
Then run `/mcp`, choose `secblast`, and approve access in your browser.

### Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "secblast": {
      "url": "https://api.secblast.com/mcp"
    }
  }
}
```

### VS Code (`.vscode/mcp.json`)
```json
{
  "servers": {
    "secblast": {
      "type": "http",
      "url": "https://api.secblast.com/mcp"
    }
  }
}
```

---

## Option 2: Local Stdio Package (`@secblast/mcp`)

For **stdio-only MCP clients**, local Docker sandboxes, or agent frameworks that spawn a local command, run `@secblast/mcp` with a free API key from [www.secblast.com/dashboard/keys](https://www.secblast.com/dashboard/keys):

```json
{
  "mcpServers": {
    "secblast": {
      "command": "npx",
      "args": ["-y", "@secblast/mcp"],
      "env": {
        "SECBLAST_API_KEY": "YOUR_API_KEY"
      }
    }
  }
}
```

### Docker
```bash
docker build -t secblast-mcp .
docker run --rm -i -e SECBLAST_API_KEY="$SECBLAST_API_KEY" secblast-mcp
```

*(Note: `initialize`, `tools/list`, `prompts/list`, and `resources/list` work without `SECBLAST_API_KEY` so registries and inspectors can read tool schemas and annotations. `tools/call` requires `SECBLAST_API_KEY`.)*

---

## Available Tools (18)

| Tool | Purpose |
|---|---|
| `sec_find_company` | Look up or screen companies by ticker, CIK, name, exchange, SIC code, state, or SPAC history. |
| `sec_latest_filing` | Fetch a company's newest filing of a form (`10-K`, `10-Q`, `8-K`, `S-4`, `DEF 14A`, `13F-HR`, `4`) by ticker or CIK. |
| `sec_list_filings` | List filings across companies by ticker, CIK, form type, 8-K item, status, and filing or acceptance date. |
| `sec_search_filings` | Full-text search across every SEC filing document and exhibit since 1993 with snippets. |
| `sec_get_filing` | Inspect one filing's documents, exhibits, amendment chain, sections, or 8-K items. |
| `sec_read_filing` | Read any document, exhibit, 10-K/10-Q/20-F/proxy/merger section, or 8-K item in paginated chunks. |
| `sec_get_financials` | Query standardized and as-reported XBRL statements, facts, time series, cross-company frames, and segments since 2009. |
| `sec_get_holdings` | Query Form 3, 4, and 5 insider trades, 13F institutional holdings, Form 144 notices, N-PORT fund holdings, and Form D offerings. |
| `sec_get_tables` | Extract parsed HTML tables with numbers and scale from 10-K, 10-Q, and 20-F primary documents. |
| `sec_get_filing_data` | Fetch the parsed structured record of a single Form D, N-PORT, 13F, Form 3/4/5, or Form 144 filing. |
| `sec_list_8k_events` | Screen Form 8-K events by item code, including extracted deal terms, earnings releases, and auditor changes. |
| `sec_list_sections` | Compare one filing section (such as Risk Factors, MD&A, or Background of the Merger) across companies and years. |
| `sec_list_spacs` | List current SPACs and completed de-SPAC mergers. |
| `sec_sic_lookup` | Search SEC SIC industry codes and filer counts. |
| `sec_watch_filings` | Create, list, or delete webhook subscriptions for new SEC filings (Builder plan and up). |
| `sec_api_docs` | Look up REST API routes, parameters, and Python/TypeScript SDK snippets (not billed). |
| `sec_create_api_key` | Create a short-lived API key (1 hour to 7 days) from an OAuth session for scripting. |
| `sec_send_feedback` | Report bugs, missing data, or missing tools directly to SEC Blast (not billed). |

---

## REST API & SDKs

- **Python SDK:** `pip install secblast` ([PyPI](https://pypi.org/project/secblast/))
- **TypeScript SDK:** `npm install @secblast/sdk` ([npm](https://www.npmjs.com/package/@secblast/sdk))
- **Coverage & live counts:** [www.secblast.com/coverage](https://www.secblast.com/coverage)
- **OpenAPI 3.1:** `https://api.secblast.com/v3/openapi.json`
- **LLM index:** [www.secblast.com/llms.txt](https://www.secblast.com/llms.txt)
- **Support:** support@secblast.com

## License

MIT — see [LICENSE](./LICENSE). SEC EDGAR data usage is governed by the [SEC Blast Data Licence](https://www.secblast.com/licence).
