import { Vonage } from "@vonage/server-sdk";
import { env, lazy } from "../env.ts";

/** Full client: sms, voice, messages, verify2, video, numbers. */
export const vonage = lazy(() => {
  const config = env.vonage();

  return new Vonage({
    apiKey: config.VONAGE_API_KEY,
    apiSecret: config.VONAGE_API_SECRET,
    applicationId: config.VONAGE_APPLICATION_ID,
    // The PEM text itself, with literal \n for line breaks, so it fits on one line in .env.
    privateKey: config.VONAGE_PRIVATE_KEY?.replaceAll("\\n", "\n"),
  });
});

export async function sendSms(to: string, text: string) {
  return vonage().sms.send({ to, from: env.vonage().VONAGE_FROM, text });
}

export async function balance(): Promise<number> {
  return Number((await vonage().accounts.getBalance()).value);
}
