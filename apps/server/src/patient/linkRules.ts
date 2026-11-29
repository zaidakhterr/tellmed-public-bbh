/**
 * The texted sign-in link, from the moment `/start` asks for one to the patient's Continue.
 * A GET of the link signs nobody in (a message app's preview opens it too, and a link someone
 * else sent would sign the reader in as them): it only sends the browser to the sign-in page,
 * with the token in the address's fragment, which browsers never send to a server. That page
 * names the clinic and the phone's last two digits and signs in on Continue. Pure, so it is
 * tested without a server.
 */

import { type SmsCounts, smsAllowed } from "./smsCap.ts";
import { linkOnScreen } from "./startAnswer.ts";

/** At most this many unexpired links per patient; a further `/start` makes none. */
export const maxLiveLinks = 5;

/** Link rows that expired longer ago than this are deleted when a new link is made. */
export const keepExpiredMs = 24 * 60 * 60_000;

/** Where a GET of the link sends the browser: the sign-in page, the token in the fragment. */
export function signInPath(slug: string, token: string): string {
  return `/c/${encodeURIComponent(slug)}/sign-in#${encodeURIComponent(token)}`;
}

/** The phone's last two digits, all the sign-in page shows of it. */
export function phoneEnd(phone: string): string {
  return phone.replace(/\D/g, "").slice(-2);
}

export type LinkAsk = SmsCounts & {
  /** The patient's links that have not expired yet. */
  live: number;
  /** Vonage has keys. */
  smsConfigured: boolean;
  /** The server knows the origin the text's link points to (`smsOrigin.ts`). */
  hasOrigin: boolean;
  /** `SIGNIN_LINK_ON_SCREEN` as set. */
  onScreenSwitch: string | undefined;
  /** `NODE_ENV === "production"`: no SMS keys alone puts no link on screen there. */
  production: boolean;
};

/** Whether a link is made, and whether it is texted. */
export type LinkAdmission = { create: boolean; text: boolean };

export type Delivery = Pick<
  LinkAsk,
  "smsConfigured" | "hasOrigin" | "onScreenSwitch" | "production"
>;

/**
 * Whether a link could go anywhere at all, before any count: a text (keys and an origin) or the
 * screen. When it can't, `/start` writes no patient row and no link.
 */
export function linkCanGo(delivery: Delivery): boolean {
  return (delivery.smsConfigured && delivery.hasOrigin) || linkOnScreen(delivery);
}

/**
 * Whether `/start` makes a link and whether it texts it. No link past `maxLiveLinks`; otherwise
 * one only when it goes somewhere: by text (keys, an origin, within the cap) or on screen (the
 * demo switch, or no keys outside production: `startAnswer.ts`). So a held text with the switch
 * off leaves no row behind.
 */
export function admitLink(ask: LinkAsk): LinkAdmission {
  if (ask.live >= maxLiveLinks) return { create: false, text: false } satisfies LinkAdmission;

  const text = ask.smsConfigured && ask.hasOrigin && smsAllowed(ask);
  const shown = linkOnScreen(ask);

  return { create: text || shown, text };
}
