/**
 * What `POST /api/patient/start` answers. The sign-in link is a bearer token, so a production
 * server never puts it in the answer: there it goes by text alone, and nobody can sign in as a
 * phone number they only typed. Outside production it goes to the browser when the demo switch
 * `SIGNIN_LINK_ON_SCREEN` is exactly `true`, or when no text can carry it (Vonage has no keys: a
 * fresh clone and the browser drives). Otherwise the answer says only whether the text went out,
 * also when it failed or the cap held it back: never the link as a fallback. Pure, so it is tested
 * without a server.
 */
export type StartAnswer = { texted: boolean; link?: string };

export type StartInput = {
  /** None when no link was made (`linkRules.ts`: past five live ones, or a held text). */
  link: string | undefined;
  texted: boolean;
  /** Vonage has its keys. */
  smsConfigured: boolean;
  /** `SIGNIN_LINK_ON_SCREEN` as set. */
  onScreenSwitch: string | undefined;
  /** `NODE_ENV === "production"`. */
  production: boolean;
};

export type OnScreenInput = Pick<StartInput, "smsConfigured" | "onScreenSwitch" | "production">;

/** Never in production. Outside it: the switch exactly `true`, or no SMS keys. */
export function linkOnScreen(input: OnScreenInput): boolean {
  if (input.production) return false;

  return input.onScreenSwitch === "true" || !input.smsConfigured;
}

export function startAnswer(input: StartInput): StartAnswer {
  return input.link !== undefined && linkOnScreen(input)
    ? { texted: input.texted, link: input.link }
    : { texted: input.texted };
}
