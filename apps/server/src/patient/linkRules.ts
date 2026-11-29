/**
 * The texted sign-in link, from the moment `/start` asks for one to the patient's Continue.
 * A GET of the link signs nobody in (a message app's preview opens it too, and a link someone
 * else sent would sign the reader in as them): it only sends the browser to the sign-in page,
 * with the token in the address's fragment, which browsers never send to a server. That page
 * names the clinic and the phone's last two digits and signs in on Continue. Pure, so it is
 * tested without a server.
 */

/** Where a GET of the link sends the browser: the sign-in page, the token in the fragment. */
export function signInPath(slug: string, token: string): string {
  return `/c/${encodeURIComponent(slug)}/sign-in#${encodeURIComponent(token)}`;
}

/** The phone's last two digits, all the sign-in page shows of it. */
export function phoneEnd(phone: string): string {
  return phone.replace(/\D/g, "").slice(-2);
}
