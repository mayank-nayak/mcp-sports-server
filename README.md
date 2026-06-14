# Sports-Stats MCP Server

A [Model Context Protocol](https://modelcontextprotocol.io) server that exposes a
read-only SQLite basketball-stats database to LLM clients (Claude Desktop, etc.),
enabling safe natural-language querying of the data.

## What it does

The server registers two tools that an LLM can call:

| Tool | Description |
|------|-------------|
| `list_schema` | Returns every table with its columns and types, so the model learns the data shape before querying. |
| `run_query` | Executes a single **read-only** `SELECT` and returns the rows as JSON. |

### Safety: read-only guardrails

`run_query` validates every statement before execution and rejects:
- anything that isn't a `SELECT` / `WITH` query,
- write & DDL keywords (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `PRAGMA`, `ATTACH`, …),
- multiple chained statements (SQL-injection style `; DROP …`).

As a second line of defense, the database itself is opened in `readonly` mode.

## Data model

A small 2024-25 season dataset (4 teams, 12 players, 6 games, 36 stat lines):

```
teams(id, name, city, conference)
players(id, name, team_id → teams, position)
games(id, season, game_date, home_team_id → teams, away_team_id → teams, home_score, away_score)
player_stats(id, player_id → players, game_id → games, points, assists, rebounds)
```

## Setup

```bash
npm install
npm run build      # compile TypeScript -> dist/
npm run seed       # create and populate sports.db
```

## Use with Claude Desktop

Add this to your Claude Desktop config
(`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS),
then restart Claude Desktop:

```json
{
  "mcpServers": {
    "sports-stats": {
      "command": "node",
      "args": ["/Users/mayanknayak/Desktop/Personal Projects/mcp-sports-server/dist/index.js"]
    }
  }
}
```

You'll see a tools icon appear. Now ask natural-language questions:

- "Who are the top 3 scorers across all games?"
- "Which team has the best win-loss record this season?"
- "What's Liam O'Brien's average assists per game?"

Claude will call `list_schema`, then write and run a `SELECT` via `run_query`.

## Smoke test (no Claude Desktop needed)

```bash
node test-client.mjs
```

Spins up the server over stdio and verifies tool discovery, schema introspection,
a real aggregate query, and that a `DELETE` is blocked by the guard.

## Stack

TypeScript · `@modelcontextprotocol/sdk` · `better-sqlite3` · `zod`
