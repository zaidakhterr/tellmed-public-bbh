// The agent's reply appears as it is made: a `data-streaming` bubble (no `data-role`, so no drive
// reads it) grows, then the final answer lands on that same element. Fixed lines show at once.
// A stream the browser drops after its first event still leaves the turn saved.
import type { DriveContext } from "../lib/browser.ts";
import { converse, copy, lang, startAsNewPatient, topicAnswers } from "../lib/patient.ts";

type Reply = {
  first: number | null;
  final: number | null;
  steps: number;
  sameElement: boolean;
  firstText: string | null;
  lastStreamed: string | null;
  finalText: string | null;
};

/**
 * Watches the turns in the page: a new patient bubble starts a reply's clock, a new
 * `[data-streaming]` bubble is its first text, a new `[data-role="agent"]` its final answer.
 */
function watchReplies() {
  const turns = document.querySelector('[data-testid="turns"]');

  if (!turns) throw new Error("no turns on screen");

  const count = (selector: string) => turns.querySelectorAll(selector).length;
  const replies: Reply[] = [];
  let patients = count('[data-role="patient"]');
  let agents = count('[data-role="agent"]');
  let sentAt = 0;
  let current: (Reply & { element?: Element }) | undefined;

  new MutationObserver(() => {
    const now = performance.now();

    if (count('[data-role="patient"]') > patients) {
      patients = count('[data-role="patient"]');
      sentAt = now;
      current = {
        first: null,
        final: null,
        steps: 0,
        sameElement: false,
        firstText: null,
        lastStreamed: null,
        finalText: null,
      };
    }

    const streaming = turns.querySelector("[data-streaming]");

    if (current && streaming) {
      if (current.first === null) {
        current.first = Math.round(now - sentAt);
        current.firstText = streaming.textContent;
        current.element = streaming;
      }

      if (current.lastStreamed !== streaming.textContent) {
        current.lastStreamed = streaming.textContent;
        current.steps += 1;
      }
    }

    if (count('[data-role="agent"]') > agents) {
      agents = count('[data-role="agent"]');

      const last = turns.querySelectorAll('[data-role="agent"]');
      const element = last[last.length - 1];

      if (current && element) {
        current.final = Math.round(now - sentAt);
        current.finalText = element.textContent;
        current.sameElement = current.element === element;
        const { element: _seen, ...reply } = current;

        replies.push(reply);
        current = undefined;
      }
    }
  }).observe(turns, { subtree: true, childList: true, characterData: true, attributes: true });

  Object.assign(window, { replies });
}

export default async function streamReply(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const agent = page.locator('[data-testid="turns"] [data-role="agent"]');
  const offerLine = {
    en: "Thank you, that's all my questions.",
    de: "Vielen Dank, das waren alle meine Fragen.",
  };

  const first = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );

  await ctx.step("a stream dropped after its first event still saves the turn", async () => {
    await agent.first().waitFor({ timeout: 20_000 });

    const dropped = await page.evaluate(
      async ([id, text, language]) => {
        const controller = new AbortController();
        const response = await fetch(`/api/intake/${id}/turn/stream`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, language }),
          signal: controller.signal,
        });
        const reader = response.body?.getReader();
        const chunk = await reader?.read();

        controller.abort();

        return {
          status: response.status,
          type: response.headers.get("content-type"),
          first: new TextDecoder().decode(chunk?.value),
        };
      },
      [first.intakeId, topicAnswers[language].complaint[0] ?? "", language],
    );

    ctx.record("dropped", dropped);
    ctx.expect(dropped.status === 200, "the streamed turn answers 200");
    ctx.expect(Boolean(dropped.type?.startsWith("application/x-ndjson")), "as ndjson");
    ctx.expect(dropped.first.startsWith('{"type":"text"'), "its first event is provisional text");

    // The reload waits for the turn the server is still finishing.
    await page.reload();
    await agent.nth(1).waitFor({ timeout: 20_000 });

    const rows = await ctx.query<{ role: string; text: string }>(
      "select role, text from intake_turns where intake_id = $1 order by id",
      first.intakeId,
    );
    const [facts] = await ctx.query<{ bodyMap: string | null; asked: string | null }>(
      `select facts->>'body_map' as "bodyMap", facts->>'asked' as asked from intakes where id = $1`,
      first.intakeId,
    );

    ctx.record("droppedRows", rows);
    ctx.record("droppedFacts", facts);
    ctx.expect(
      rows.map((row) => row.role).join(",") === "agent,patient,agent",
      "greeting, the patient's turn and the agent's reply are saved",
    );
    ctx.expect(
      (await agent.last().textContent()) === rows.at(-1)?.text,
      "the reload shows the saved reply",
    );
    ctx.expect(
      Boolean(facts?.bodyMap || facts?.asked),
      "the reply's question is recorded with it (body picture or asked)",
    );
    await ctx.shot("dropped-reloaded");
  });

  await ctx.step(
    "the screen's stream breaks after its first event: it reloads, never sends again",
    async () => {
      // The real turn runs on the server; the browser only gets its first line, then the end.
      let firstLine = "";

      await page.route("**/api/intake/*/turn/stream", async (route) => {
        const response = await route.fetch();
        const body = await response.text();

        firstLine = body.split("\n")[0] ?? "";
        await route.fulfill({ response, body: `${firstLine}\n` });
      });

      const before = await agent.count();

      await page
        .getByRole("textbox", { name: copy[language].answer })
        .fill(topicAnswers[language].location[0] ?? "");
      await page.getByRole("button", { name: copy[language].submit, exact: true }).click();
      await agent.nth(before).waitFor({ timeout: 40_000 });
      await page.unroute("**/api/intake/*/turn/stream");

      const rows = await ctx.query<{ role: string; text: string }>(
        "select role, text from intake_turns where intake_id = $1 order by id",
        first.intakeId,
      );

      ctx.record("recoveredRows", rows);
      ctx.record("recoveredFirstLine", firstLine);
      ctx.expect(
        firstLine.startsWith('{"type":"text"'),
        "the cut stream held only provisional text",
      );
      ctx.expect(
        rows.filter((row) => row.role === "patient").length === 2,
        "the patient's turn was sent once",
      );
      ctx.expect(rows.at(-1)?.role === "agent", "the server saved the reply");
      ctx.expect(
        (await agent.last().textContent()) === rows.at(-1)?.text,
        "the screen shows the saved reply as a final bubble",
      );
      ctx.expect(
        (await page.locator("[data-streaming]").count()) === 0,
        "no provisional bubble is left",
      );
      await ctx.shot("recovered");
    },
  );

  const second = await ctx.step("another new patient answers until the times", async () => {
    // Signed out first, so /c/demo asks for a phone number again.
    await ctx.context.clearCookies();

    const started = await startAsNewPatient(ctx);

    await agent.first().waitFor({ timeout: 20_000 });
    await page.evaluate(watchReplies);

    let shot = false;
    const photograph = page
      .locator("[data-streaming]")
      .first()
      .waitFor({ timeout: 30_000 })
      .then(async () => {
        await ctx.shot("streaming");
        shot = true;
      })
      .catch(() => {});

    const { said } = await converse(ctx, started.intakeId);

    await photograph;
    ctx.record("said", said);
    ctx.record("streamingShot", shot);

    return started;
  });

  await ctx.step(
    "each reply grew in place before its final answer; fixed lines at once",
    async () => {
      const replies: Reply[] = await page.evaluate(() => Reflect.get(window, "replies"));
      const streamed = replies.filter((reply) => reply.first !== null);
      const offer = replies.find((reply) => reply.finalText?.startsWith(offerLine[language]));

      ctx.record("replies", replies);
      ctx.record("intakeId", second.intakeId);
      ctx.expect(replies.length >= 8, `replies watched (${replies.length})`);
      ctx.expect(
        streamed.length * 2 >= replies.length,
        `most replies showed before their final answer (${streamed.length} of ${replies.length})`,
      );
      ctx.expect(
        streamed.every((reply) => reply.sameElement),
        "every streamed bubble became the final bubble in place",
      );
      ctx.expect(
        streamed.every((reply) => (reply.first ?? 0) < (reply.final ?? 0)),
        "the text showed before the final answer",
      );
      ctx.expect(
        offer !== undefined && offer.first !== null && offer.first < 500,
        `the fixed offer line showed at once (${offer?.first} ms, final ${offer?.final} ms)`,
      );
      ctx.expect(
        (await page.locator("[data-streaming]").count()) === 0,
        "no provisional bubble is left",
      );
      ctx.record(
        "replaced",
        streamed.filter((reply) => reply.lastStreamed !== reply.finalText).length,
      );
      await ctx.shot("offered");
    },
  );
}
