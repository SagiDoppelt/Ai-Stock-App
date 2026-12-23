/** AI explanations: short structured output. The network is mocked, so no paid calls. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicProvider, MAX_TOKENS } from "@/lib/ai/provider";
import { parseInsight } from "@/lib/ai/insight";

const good = { sentiment: "negative", bottomLine: "שלילי ל-NVDA: מגבלות היצוא מצמצמות מכירות.", points: ["א", "ב"], watch: null };

function mockReply(text: string, stop_reason = "end_turn") {
  const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    Response.json({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return { ai: new AnthropicProvider("test-key", "claude-opus-5-5"), body: () => JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) };
}
afterEach(() => vi.unstubAllGlobals());

describe("AI explanations", () => {
  it("asks for the insight schema with a small token limit", async () => {
    const { ai, body } = mockReply(JSON.stringify(good));
    expect((await ai.generate({ task: "t", facts: {} })).insight).toEqual(good);
    expect(body()).toMatchObject({ max_tokens: MAX_TOKENS, output_config: { effort: "low", format: { type: "json_schema", schema: { additionalProperties: false } } } });
    expect(MAX_TOKENS).toBeLessThanOrEqual(1200);
  });

  it("never shows more than three points", async () => {
    const { ai } = mockReply(JSON.stringify({ ...good, points: ["1", "2", "3", "4", "5"] }));
    expect((await ai.generate({ task: "t", facts: {} })).insight.points).toEqual(["1", "2", "3"]);
  });

  it("fails clearly on a cut-off, malformed or refused answer", async () => {
    await expect(mockReply(JSON.stringify(good), "max_tokens").ai.generate({ task: "t", facts: {} })).rejects.toThrow("לא התקבל הסבר תקין");
    await expect(mockReply('{"sentiment":"great"}').ai.generate({ task: "t", facts: {} })).rejects.toThrow("לא התקבל הסבר תקין");
    await expect(mockReply(JSON.stringify(good), "refusal").ai.generate({ task: "t", facts: {} })).rejects.toThrow("סירב");
  });

  it("treats report summaries saved by older versions as plain text", () => {
    expect(parseInsight("## עובדות\n- משהו")).toBeNull();
    expect(parseInsight(JSON.stringify(good))).toEqual(good);
  });
});
