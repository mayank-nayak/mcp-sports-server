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
    sql: `SELECT p.name, SUM(s.points) AS total_points
          FROM player_stats s JOIN players p ON p.id = s.player_id
          GROUP BY p.id ORDER BY total_points DESC LIMIT 3`,
  },
});
console.log("\nTOP SCORERS:\n" + top.content[0].text);

const blocked = await client.callTool({
  name: "run_query",
  arguments: { sql: "DELETE FROM players" },
});
console.log("\nGUARD TEST (DELETE):", blocked.isError ? "BLOCKED -> " + blocked.content[0].text : "NOT BLOCKED (bad!)");

await client.close();
