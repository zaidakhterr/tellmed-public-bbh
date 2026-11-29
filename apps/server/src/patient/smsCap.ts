/** How many sign-in texts may go out: per phone number and in total, each within its window. */
export type SmsLimits = {
  perNumber: number;
  perNumberMs: number;
  total: number;
  totalMs: number;
};

/** Three texts to one number in ten minutes, sixty to everyone in an hour: enough for a demo, not for abuse. */
export const smsLimits: SmsLimits = {
  perNumber: 3,
  perNumberMs: 10 * 60_000,
  total: 60,
  totalMs: 60 * 60_000,
};

/**
 * A cap on texts for one server process, so a public page can't be used to
 * text a stranger over and over or to empty the account. `allow(phone, now)`
 * says whether one more text may go to that number and counts it when it may.
 */
export function createSmsCap(limits: SmsLimits = smsLimits) {
  const sent: { phone: string; at: number }[] = [];

  return {
    allow(phone: string, now: number): boolean {
      const oldest = now - Math.max(limits.perNumberMs, limits.totalMs);

      while (sent[0] && sent[0].at <= oldest) sent.shift();

      const recent = sent.filter((text) => text.at > now - limits.totalMs).length;

      const toNumber = sent.filter(
        (text) => text.phone === phone && text.at > now - limits.perNumberMs,
      ).length;

      if (recent >= limits.total || toNumber >= limits.perNumber) return false;

      sent.push({ phone, at: now });

      return true;
    },
  };
}
