import { z } from "zod";
import { env } from "../env.ts";

/**
 * F13 Espresso: words in, one SVG out, over an OpenAI-style chat completions route.
 * Measured on 28 Nov 2026: textbook diagrams, charts and already-seen
 * drawings come back in 1 to 3 s, maps in 3 to 5 s, and a drawing of a new
 * thing in 10 to 15 s.
 */
const completion = z.object({
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })], z.unknown()),
  /** Only when `photo: true` was asked for and one was made. */
  generated_image: z.object({ image: z.object({ b64_json: z.string() }) }).optional(),
});

const failure = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export type DrawOptions = {
  /** Name each part of a drawing beside it. Drawings only. */
  labels?: boolean;
  /** Language of those labels, such as "de". */
  language?: string;
  /** Also make a photo of what a drawing or diagram shows, in the picture's frame. */
  photo?: boolean;
  /**
   * A picture of your own (PNG, JPEG or WebP bytes, at most 5 MB) to draw from.
   * With one, the answer is always a drawing of that picture, never a diagram.
   */
  reference?: Uint8Array;
  signal?: AbortSignal;
};

export type Picture = {
  svg: string;
  /** Base64 PNG covering the SVG's whole viewBox, when `photo` was asked for and made. */
  photo?: string;
  /** How long the request that succeeded took. */
  milliseconds: number;
  attempts: number;
};

/** 422: the words name nothing to draw. Ask again in other words. */
export class CannotDraw extends Error {
  readonly request: string;

  constructor(request: string) {
    super(`Espresso cannot draw "${request}"`);
    this.name = "CannotDraw";
    this.request = request;
  }
}

/**
 * The limit is 2 requests a second for one email address, so starts are
 * spaced out. This holds per process only; a 429 covers the rest.
 */
const spacing = 550;
const maxAttempts = 3;
let nextStart = 0;

function pause(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function turn() {
  const now = Date.now();
  const start = Math.max(now, nextStart);

  nextStart = start + spacing;

  if (start > now) await pause(start - now);
}

/** Most a reference image may weigh, as F13 counts it. */
export const referenceLimit = 5 * 1024 * 1024;

/** The user message: the words alone, or the words and the reference image as a data URL. */
function content(request: string, reference: Uint8Array | undefined) {
  if (!reference) return request;

  if (reference.byteLength > referenceLimit) throw new Error("a reference image is at most 5 MB");

  // F13 reads the type from the picture itself, so the data URL's type need not match it.
  const url = `data:image/png;base64,${Buffer.from(reference).toString("base64")}`;
  const words = request.trim() ? [{ type: "text", text: request }] : [];

  return [...words, { type: "image_url", image_url: { url } }];
}

async function send(request: string, options: DrawOptions) {
  const config = env.espresso();

  await turn();

  return fetch(`${config.ESPRESSO_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.ESPRESSO_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "espresso",
      messages: [{ role: "user", content: content(request, options.reference) }],
      labels: options.labels ?? false,
      language: options.language ?? "en",
      photo: options.photo ?? false,
    }),
    signal: options.signal ?? AbortSignal.timeout(120_000),
  });
}

async function reason(response: Response) {
  const body = failure.safeParse(await response.json().catch(() => null));

  return body.success ? `${body.data.error.code}: ${body.data.error.message}` : "no error body";
}

/** Draw one picture. Nothing is remembered between calls: put everything in `request`. */
export async function draw(request: string, options: DrawOptions = {}): Promise<Picture> {
  for (let attempt = 1; ; attempt += 1) {
    const started = Date.now();
    const response = await send(request, options);

    if (response.ok) {
      const body = completion.parse(await response.json());

      return {
        svg: body.choices[0].message.content,
        photo: body.generated_image?.image.b64_json,
        milliseconds: Date.now() - started,
        attempts: attempt,
      };
    }

    if (response.status === 422) throw new CannotDraw(request);

    const retryable = [429, 502, 504].includes(response.status);

    if (!retryable || attempt >= maxAttempts) {
      throw new Error(`Espresso ${response.status} ${await reason(response)}`);
    }

    if (response.status === 429) {
      await pause(Number(response.headers.get("retry-after") ?? 1) * 1000);
    }
  }
}

/** Cheap check that the key works. */
export async function modelIds(): Promise<string[]> {
  const config = env.espresso();

  const response = await fetch(`${config.ESPRESSO_BASE_URL}/models`, {
    headers: { authorization: `Bearer ${config.ESPRESSO_API_KEY}` },
  });

  if (!response.ok) throw new Error(`Espresso ${response.status} ${await reason(response)}`);

  const body = z
    .object({ data: z.array(z.object({ id: z.string() })) })
    .parse(await response.json());

  return body.data.map((model) => model.id);
}

export type PictureOutline = {
  title: string;
  /** Espresso's own account of what the picture shows; empty for a free drawing. */
  description: string;
  /** Ids of the parts, as in `data-part="left-ventricle"`. Empty for a free drawing. */
  parts: string[];
};

const furniture = new Set(["title", "subtitle", "legend", "x-axis", "y-axis", "background"]);

function decoded(text: string) {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

/**
 * What a picture holds, read from its markup. Diagrams and charts carry a
 * title, a description and one `data-part` group per part (a chart's arrows
 * are named "from.to" and left out), so a script can point at parts by id.
 */
export function outline(svg: string): PictureOutline {
  const title = /<title[^>]*>([^<]*)<\/title>/.exec(svg)?.[1] ?? "";
  const description = /<desc[^>]*>([^<]*)<\/desc>/.exec(svg)?.[1] ?? "";
  const ids = [...svg.matchAll(/data-part="([^"]+)"/g)].flatMap((match) => match[1] ?? []);
  const parts = [...new Set(ids)].filter((id) => !id.includes(".") && !furniture.has(id));

  return { title: decoded(title), description: decoded(description), parts };
}
