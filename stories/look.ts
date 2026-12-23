/**
 * A look at an office's picture before it goes out. What the Weather Service makes itself anyone may show, but some
 * offices put in a photo somebody sent them, a road camera's picture or a stock photo, and neither the story nor its
 * description says so: it only stands in the picture, if anywhere. So Claude Haiku looks at each one and says what is
 * in it, and the rule here decides. Only a picture that is certainly all their own passes.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { STORY_MODEL } from "./write";

const SeenSchema = z.object({
  parts: z
    .array(
      z.object({
        what: z.string().describe("What this part is, in a few words."),
        kind: z.enum(["map", "table or chart", "text", "drawing or icon", "satellite or radar picture", "logo", "photograph"]).describe('"photograph" for anything taken with a camera, however small, faded, darkened or covered with text.'),
      }),
    )
    .describe("Every part of the picture, the background first."),
  others: z
    .array(z.string())
    .describe("Every name, credit, account, website, watermark or logo printed anywhere in it, as it is written, that belongs to anyone but the National Weather Service, NOAA or another agency of the U.S. government. Names of places don't count, nor do the icons of social networks beside the office's own account."),
  clear: z.boolean().describe("Whether the picture could be seen well enough to be sure of all this."),
});
export type Seen = z.infer<typeof SeenSchema>;

const QUESTION = `This picture was published by a local office of the U.S. National Weather Service. List what is in it.

Look closely at the background and along the edges. Backgrounds are often a photograph of the sky, a road, trees or water, made darker or blurred so that the text on it can be read: that is still a photograph. Photo credits are small and often stand in a corner ("Photo: @name", "Courtesy of ...", "Images via ...").`;

/** The Weather Service's own names, and the icons beside its accounts, in case they are listed too: alone, or with an office's place after them ("NWS Topeka, KS"). A person's name may follow as well, so two words need the state. */
const ITS_OWN = /^(@?NWS[A-Z][A-Za-z]*( [A-Z][a-z]+)?|(X|Twitter|Facebook|Instagram|YouTube)( logo| icon)?|(https?:\/\/)?(www\.)?(weather|noaa)\.gov(\/\S*)?|NOAA|National Oceanic and Atmospheric Administration|(U\.?S\.? )?Department of Commerce|(NWS|National Weather Service)( [A-Z][\w.-]+|( [A-Z][\w./-]+)+,? [A-Z]{2})?)$/;

/** Why a picture can't be shown as the government's own, or null when it can. */
export function objection({ parts, others, clear }: Seen): string | null {
  const photos = parts.filter((p) => p.kind === "photograph");
  if (photos.length) return `a photograph: ${photos.map((p) => p.what).join(", ")}`;
  const names = others.filter((n) => n.trim() && !ITS_OWN.test(n.trim()));
  if (names.length) return `someone else's name: ${names.join(", ")}`;
  return clear && parts.length ? null : "it couldn't be seen well enough to be sure";
}

/** Looks at a picture (WebP): null when it may be shown, else why not. Throws when there is no clear answer. */
export type Look = (picture: Uint8Array) => Promise<string | null>;

export function looker(stop: AbortSignal, client = new Anthropic({ maxRetries: 1 })): Look {
  return async (picture) => {
    const response = await client.messages.parse(
      {
        model: STORY_MODEL,
        max_tokens: 6000,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/webp", data: Buffer.from(picture).toString("base64") } },
              { type: "text", text: QUESTION },
            ],
          },
        ],
        output_config: { format: zodOutputFormat(SeenSchema) },
      },
      { signal: stop, timeout: 60_000 },
    );
    if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new Error(`no answer about the picture (${response.stop_reason})`);
    return objection(response.parsed_output);
  };
}
