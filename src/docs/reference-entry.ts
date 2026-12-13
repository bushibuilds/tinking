// What scripts/docs.mjs needs to write the MCP reference from the server itself: the tools and the
// instructions exactly as an agent receives them (tools/list, initialize), and each example call in
// docs/mcp.md answered by a real server on a Field in a scratch folder. The Node host: these are
// the computer's own server and engine. No supervisor is attached, so no AI or shell is started.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FieldStore } from "../engine/runtime.js";
import { createTinkingMcpServer } from "../mcp/server.js";

export interface ToolEntry {
  name: string;
  title?: string;
  description: string;
  inputSchema: unknown;
  annotations?: unknown;
}

/** A server on `dataDir`, as an AI harness sees it (a client that shows no page). */
export async function connect(dataDir: string, harness = "claude-code"): Promise<{
  tools: ToolEntry[];
  instructions: string;
  call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }>;
  close(): Promise<void>;
}> {
  const store = new FieldStore(dataDir);
  const server = createTinkingMcpServer({ store, cwd: dataDir, harness, agentName: "Claude" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "tinking-docs", version: "1.0.0" }, { capabilities: {} });
  await Promise.all([server.connect(a), client.connect(b)]);
  const tools = (await client.listTools()).tools as ToolEntry[];
  return {
    tools,
    instructions: client.getInstructions() ?? "",
    async call(name, args) {
      const res = (await client.callTool({ name, arguments: args })) as { content?: Array<{ type: string; text?: string }>; isError?: boolean };
      const text = (res.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : `[${c.type}]`)).join("\n");
      return { text, isError: Boolean(res.isError) };
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}
