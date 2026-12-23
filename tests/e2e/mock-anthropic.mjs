/**
 * Stand-in for the Anthropic API in E2E tests (ANTHROPIC_BASE_URL points here), so
 * tests never make paid calls. Streams a tool call, then a text answer. Requests
 * for structured output (AI explanations) get a fixed insight.
 */
import { createServer } from "node:http";

const port = Number(process.env.MOCK_ANTHROPIC_PORT ?? 3101);

function plan(body) {
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) {
    return { text: last.content[0].is_error ? `שגיאת כלי: ${last.content[0].content}` : "תשובת בדיקה: ההצעה או הנתונים מוכנים." };
  }
  const text = typeof last.content === "string" ? last.content : last.content.map((b) => b.text ?? "").join("");
  if (text.includes("הוסף X-CHIP")) return { tool: "propose_add_holding", input: { symbol: "X-CHIP", purchase_price_usd: 120, quantity: null, portfolio_name: null } };
  if (text.includes("תמחק X-CHIP")) return { tool: "propose_remove_holding", input: { symbol: "X-CHIP", portfolio_name: null } };
  return { tool: "get_portfolio", input: {} };
}

createServer(async (req, res) => {
  if (req.method !== "POST") return res.end("ok");
  let raw = "";
  for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  if (body.output_config?.format) {
    const insight = { sentiment: "positive", bottomLine: "שורה תחתונה לבדיקה.", points: ["עובדה א", "עובדה ב"], watch: "סיכון לבדיקה" };
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(insight) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
  }
  const p = plan(body);
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  send("message_start", { message: { id: "msg_mock", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  send("content_block_start", { index: 0, content_block: p.tool ? { type: "tool_use", id: `toolu_${Date.now()}`, name: p.tool, input: {} } : { type: "text", text: "" } });
  send("content_block_delta", { index: 0, delta: p.tool ? { type: "input_json_delta", partial_json: JSON.stringify(p.input) } : { type: "text_delta", text: p.text } });
  send("content_block_stop", { index: 0 });
  send("message_delta", { delta: { stop_reason: p.tool ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } });
  send("message_stop", {});
  res.end();
}).listen(port, "127.0.0.1");
