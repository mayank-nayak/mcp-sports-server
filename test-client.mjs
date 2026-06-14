// Smoke test: spins up the server over stdio and exercises both tools + the guard.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/index.js"],
});

const client = new Client({ name: "smoke-test", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log("TOOLS:", tools.map((t) => t.name).join(", "));

const schema = await client.callTool({ name: "list_schema", arguments: {} });
console.log("\nSCHEMA (first 200 chars):\n" + schema.content[0].text.slice(0, 200) + "...");

const top = await client.callTool({
  name: "run_query",
  arguments: {
    sql: `SELECT t.franchise, COUNT(*) AS wins
          FROM games g JOIN teams t
            ON t.id = CASE WHEN g.home_score > g.away_score THEN g.home_team_id ELSE g.away_team_id END
          WHERE g.season = 1996
          GROUP BY t.id ORDER BY wins DESC LIMIT 3`,
  },
});
console.log("\nMOST WINS, 1996 SEASON:\n" + top.content[0].text);

const blocked = await client.callTool({
  name: "run_query",
  arguments: { sql: "DELETE FROM games" },
});
console.log("\nGUARD TEST (DELETE):", blocked.isError ? "BLOCKED -> " + blocked.content[0].text : "NOT BLOCKED (bad!)");

await client.close();
