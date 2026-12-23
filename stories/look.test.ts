import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { looker, objection, type Seen } from "./look";

const seen = (over: Partial<Seen> = {}): Seen => ({ parts: [{ what: "Map of snow amounts", kind: "map" }, { what: "What to expect", kind: "text" }, { what: "NWS and NOAA logos", kind: "logo" }], others: [], clear: true, ...over });

describe("whether an office's picture may be shown as the government's own", () => {
  it("is yes for maps, tables, text and drawings", () => {
    expect(objection(seen())).toBeNull();
    expect(objection(seen({ others: ["@NWSTopeka", "weather.gov/top", "NOAA", "National Weather Service Topeka, KS", "NWS Twin Cities/Chanhassen, MN", "National Weather Service", "NWSCaribou", "NWSSan Diego", "Facebook logo", "X"] }))).toBeNull();
  });
  it("is no with a photograph in it, credited or not", () => {
    expect(objection(seen({ parts: [...seen().parts, { what: "A snowy road behind the text", kind: "photograph" }] }))).toContain("A snowy road behind the text");
  });
  it("is no with anyone else's name on it", () => {
    for (const name of ["Photo: @sandiegoville1984", "KanDrive.org", "Getty Images", "NWSfan Photography", "NWS Jane Doe", "National Weather Service / Jane Doe"]) expect(objection(seen({ others: [name] })), name).toContain(name);
  });
  it("is no when in doubt", () => {
    expect(objection(seen({ clear: false }))).not.toBeNull();
    expect(objection(seen({ parts: [] }))).not.toBeNull();
  });
});

describe("looking", () => {
  const client = (answer: object) => {
    const asked: { params: Anthropic.MessageCreateParams; options: Anthropic.RequestOptions }[] = [];
    const parse = async (params: Anthropic.MessageCreateParams, options: Anthropic.RequestOptions) => {
      asked.push({ params, options });
      return { stop_reason: "end_turn", parsed_output: seen(), ...answer };
    };
    return { asked, client: { messages: { parse } } as unknown as Anthropic };
  };
  const stop = new AbortController().signal;

  it("sends the picture as it would be shown", async () => {
    const { asked, client: c } = client({});
    expect(await looker(stop, c)(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(asked[0]!.params.messages[0]!.content).toMatchObject([{ type: "image", source: { type: "base64", media_type: "image/webp", data: "AQID" } }, { type: "text" }]);
    expect(asked[0]!.options.signal).toBe(stop);
  });
  it("takes no answer, or half of one, for a no", async () => {
    for (const answer of [{ stop_reason: "refusal", parsed_output: null }, { stop_reason: "max_tokens" }, { parsed_output: null }]) await expect(looker(stop, client(answer).client)(new Uint8Array(1)), JSON.stringify(answer)).rejects.toThrow();
  });
});
