/**
 * Whether the patient may still change an intake's marks, pure. Only while the
 * intake is open: once it is completed (finished or booked) the clinic reads
 * the marks as they were, and an emergency intake keeps what it had.
 */
export type MarksAccess = "write" | "closed" | "read" | "none";

/** The patient's own intake: writable while open, else closed (reading stays). */
export function ownerAccess(status: string): MarksAccess {
  return status === "open" ? "write" : "closed";
}

/** The refusal for a save on a closed intake. */
export const closedRefusal = { error: "intake closed", code: "intake_closed" } as const;
