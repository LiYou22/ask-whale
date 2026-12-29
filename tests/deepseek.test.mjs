// Run with node --experimental-strip-types --test tests/deepseek.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { complete } from "../src/deepseek.ts";

function mockStream(t, events) {
  const bytes = new TextEncoder().encode(events.map(event =>
    "data: " + (typeof event === "string" ? event : JSON.stringify(event)) + "\r\n\r\n"
  ).join(""));
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  })));
}

test("reassembles split UTF-8 and interleaved tool arguments, including usage", async t => {
  mockStream(t, [
    { choices: [{ delta: { content: "🐳", tool_calls: [
      { index: 0, id: "a", function: { name: "search_code", arguments: '{"query":' } },
      { index: 1, id: "b", function: { name: "list_files", arguments: '{"repo":' } },
    ] } }] },
    { choices: [{ finish_reason: "tool_calls", delta: { tool_calls: [
      { index: 1, function: { arguments: '"test"}' } },
      { index: 0, function: { arguments: '"main"}' } },
    ] } }] },
    { choices: [], usage: { completion_tokens: 25, prompt_tokens: 100 } },
    "[DONE]",
  ]);
  let answer = "";
  const result = await complete("test", "test", [], [{}], text => answer += text);
  assert.equal(answer, "🐳");
  assert.equal(result.usage.completion_tokens, 25);
  assert.deepEqual(result.toolCalls.map(c => [c.id, JSON.parse(c.function.arguments)]),
    [["a", { query: "main" }], ["b", { repo: "test" }]]);
});

test("rejects a disconnected stream before signing a partial reply", async t => {
  mockStream(t, [{ choices: [{ delta: { content: "partial" } }] }]);
  await assert.rejects(complete("test", "test", [], [], () => {}), /Incomplete DeepSeek stream/);
});
