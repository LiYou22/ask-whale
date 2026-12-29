type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
export type Message =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: string | null; tool_calls: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

type Chunk = {
  error?: unknown;
  usage?: { prompt_tokens: number; completion_tokens: number; prompt_cache_hit_tokens?: number };
  choices: {
    finish_reason?: string;
    delta?: {
      content?: string;
      tool_calls?: { index: number; id?: string; function?: Partial<ToolCall["function"]> }[];
    };
  }[];
};

// DeepSeek sends one JSON event per data line. Network chunks can split UTF-8
// characters, JSON strings, and even the final newline.
async function* events(body: ReadableStream<Uint8Array>) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      const lines = (pending + (value ?? "")).split("\n");
      pending = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        if (data) yield JSON.parse(data) as Chunk;
      }
      if (done) throw new Error("Incomplete DeepSeek stream");
    }
  } finally {
    await reader.cancel();
  }
}

export async function complete(
  apiKey: string, model: string, messages: Message[], tools: object[], sendText: (text: string) => void,
) {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model, messages, max_tokens: 2000, thinking: { type: "disabled" },
      stream: true, stream_options: { include_usage: true },
      ...(tools.length ? { tools } : {}),
    }),
  });
  if (!res.ok || !res.body) throw new Error(`DeepSeek HTTP ${res.status}`);

  const calls = new Map<number, ToolCall>();
  let content = "";
  let finish: string | undefined;
  let usage: Chunk["usage"];
  for await (const chunk of events(res.body)) {
    if (chunk.error) throw new Error("DeepSeek stream error");
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices[0];
    if (choice?.finish_reason) finish = choice.finish_reason;
    const delta = choice?.delta;
    if (delta?.content) {
      content += delta.content;
      sendText(delta.content);
    }
    for (const part of delta?.tool_calls ?? []) {
      const call: ToolCall = calls.get(part.index) ?? { id: "", type: "function", function: { name: "", arguments: "" } };
      if (part.id) call.id = part.id;
      call.function.name += part.function?.name ?? "";
      call.function.arguments += part.function?.arguments ?? "";
      calls.set(part.index, call);
    }
  }
  if (!finish || !["stop", "length", "content_filter", "tool_calls"].includes(finish)) {
    throw new Error("Unexpected DeepSeek finish reason");
  }
  if (finish === "tool_calls" && (!tools.length || !calls.size)) throw new Error("Unexpected tool request");
  const toolCalls = finish === "tool_calls" ? [...calls.values()] : [];
  if (toolCalls.some(call => !call.id || !call.function.name)) throw new Error("Incomplete tool call");
  return { content, finish, usage, toolCalls };
}
