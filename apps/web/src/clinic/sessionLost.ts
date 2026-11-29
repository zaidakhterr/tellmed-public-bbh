import { createContext, useContext } from "react";

/**
 * Called by any clinic page whose request answered 401: the portal drops every page and shows
 * the sign-in form (`Portal` in Clinic.tsx provides it).
 */
export const SessionLost = createContext<() => void>(() => undefined);

export function useSessionLost(): () => void {
  return useContext(SessionLost);
}
