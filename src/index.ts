/**
 * MCP server exposing a read-only SQLite basketball-stats database to LLM clients.
 *
 * Tools:
 *   - list_schema : returns tables, columns, and types so the model knows the data shape.
 *   - run_query   : executes a single read-only SELECT and returns rows as JSON.
 *
 * Safety: run_query only permits SELECT/WITH queries. Any write/DDL/PRAGMA/ATTACH
 * statement, or attempts to chain multiple statements, are rejected before execution.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import Database from "better-sqlite3";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "..", "sports.db");

// Open the database in read-only mode as a second line of defense.
const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });

const MAX_ROWS = 500;

/** Returns an error string if the SQL is not a safe read-only query, else null. */
function validateReadOnly(sqlRaw: string): string | null {
  // Strip comments and trim.
  const sql = sqlRaw
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim();

  if (!sql) return "Query is empty.";

  // Reject statement chaining (allow a single optional trailing semicolon).
  const withoutTrailing = sql.replace(/;\s*$/, "");
  if (withoutTrailing.includes(";")) {
    return "Multiple statements are not allowed. Submit a single SELECT query.";
  }

  // Must begin with SELECT or WITH (CTE).
  if (!/^(select|with)\b/i.test(withoutTrailing)) {
    return "Only read-only SELECT queries are allowed.";
  }

  // Block write / DDL / dangerous keywords anywhere in the statement.
  const forbidden = /\b(insert|update|delete|drop|alter|create|replace|truncate|attach|detach|pragma|vacuum|reindex)\b/i;
  const match = withoutTrailing.match(forbidden);
  if (match) {
    return `Disallowed keyword "${match[0].toUpperCase()}". This server is read-only.`;
  }

  return null;
}

const server = new McpServer({
  name: "sports-stats",
  version: "1.0.0",
});

// --- Tool: list_schema ----------------------------------------------------
server.tool(
  "list_schema",
  "List all tables in the sports-stats database with their columns and types. Call this first to learn the data shape before writing a query.",
  async () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[];

    const schema = tables.map((t) => {
      const cols = db.prepare(`PRAGMA table_info(${t.name})`).all() as any[];
      return {
        table: t.name,
        columns: cols.map((c) => ({
          name: c.name,
          type: c.type,
          primary_key: c.pk === 1,
          not_null: c.notnull === 1,
        })),
      };
    });

    return {
      content: [{ type: "text", text: JSON.stringify(schema, null, 2) }],
    };
  }
);

// --- Tool: run_query ------------------------------------------------------
server.tool(
  "run_query",
  "Execute a single read-only SQL SELECT query against the sports-stats database and return the rows. Only SELECT/WITH queries are permitted.",
  { sql: z.string().describe("A single read-only SQL SELECT statement.") },
  async ({ sql }) => {
    const error = validateReadOnly(sql);
    if (error) {
      return { isError: true, content: [{ type: "text", text: `Rejected: ${error}` }] };
    }

    try {
      const rows = db.prepare(sql).all() as unknown[];
      const truncated = rows.length > MAX_ROWS;
      const payload = {
        row_count: rows.length,
        truncated,
        rows: truncated ? rows.slice(0, MAX_ROWS) : rows,
      };
      return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
    } catch (e: any) {
      return { isError: true, content: [{ type: "text", text: `SQL error: ${e.message}` }] };
    }
  }
);

// --- Start ----------------------------------------------------------------
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("sports-stats MCP server running on stdio");
