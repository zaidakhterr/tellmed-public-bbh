/** `pnpm smoke`: one cheap live call per partner. Partners without keys are reported, not failed. */
import {
  espresso,
  gradium,
  isConfigured,
  llm,
  type Partner,
  postgres,
  vonage,
} from "@tellmed/partners";

const checks: [Partner, () => Promise<string>][] = [
  [
    "gemini",
    async () => {
      const decision = await llm.decide("Is 7 a prime number?", ["yes", "no"]);

      return `decided "${decision.choice}" at ${decision.confidence}`;
    },
  ],
  ["gradium", async () => `${(await gradium.creditsLeft()) ?? "?"} credits left`],
  ["vonage", async () => `balance €${(await vonage.balance()).toFixed(2)}`],
  ["aikido", async () => "Zen is on (AIKIDO_BLOCK or AIKIDO_TOKEN); it starts with the server"],
  ["postgres", async () => (await postgres.serverVersion()).slice(0, 40)],
  ["espresso", async () => `models: ${(await espresso.modelIds()).join(", ")}`],
];

let failed = false;

for (const [name, check] of checks) {
  if (!isConfigured(name)) {
    console.log(`-  ${name.padEnd(11)} not configured (no keys in .env)`);
    continue;
  }

  try {
    console.log(`ok ${name.padEnd(11)} ${await check()}`);
  } catch (error) {
    failed = true;
    console.log(`XX ${name.padEnd(11)} ${error instanceof Error ? error.message : error}`);
  }
}

process.exit(failed ? 1 : 0);
