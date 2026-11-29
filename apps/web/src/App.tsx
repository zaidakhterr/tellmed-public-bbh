import { Loading03Icon } from "@hugeicons/core-free-icons";
import { Suspense, useEffect } from "react";
import { BrowserRouter, Outlet, Route, Routes, useLocation } from "react-router";
import { Icon } from "@/components/Icon.tsx";
import { Frame } from "./Frame.tsx";
import { Home, NotFound } from "./Home.tsx";
import { LanguageProvider, useStrings } from "./i18n/index.ts";
import { Entry } from "./patient/Entry.tsx";
import { strings } from "./patient/entry-strings.ts";
import {
  Atlas,
  BodyPinsDev,
  Clinic,
  DevSlots,
  DevVoice,
  Intake,
  preloadIntake,
  SignIn,
} from "./screens.tsx";

/**
 * Every route of the app. An area adds screens inside its own component
 * (the clinic portal owns everything under /clinic/), so this file rarely changes.
 *
 * The call screen is part of the first script; the other screens are chunks of their own
 * (screens.tsx). One Suspense boundary sits above them all, and the router changes route in a
 * transition, so a screen whose chunk is still loading leaves the current screen in place.
 */
export function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <Routes>
          <Route element={<Frame />}>
            <Route element={<Screens />}>
              <Route index element={<CallFirst screen={<Home />} />} />
              <Route path="c/:slug" element={<CallFirst screen={<Entry />} />} />
              <Route path="c/:slug/sign-in" element={<SignIn />} />
              <Route path="c/:slug/intake/:intakeId" element={<Intake />} />
              <Route path="clinic/*" element={<Clinic />} />
              <Route path="dev/atlas" element={<Atlas />} />
              <Route path="dev/pins" element={<BodyPinsDev />} />
              <Route path="dev/slots" element={<DevSlots />} />
              <Route path="dev/voice" element={<DevVoice />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Routes>
      </LanguageProvider>
    </BrowserRouter>
  );
}

/** The boundary every lazy screen suspends to. */
function Screens() {
  return (
    <Suspense fallback={<Opening />}>
      <Outlet />
    </Suspense>
  );
}

/**
 * Shown only when the page is opened at a lazy screen's own address, until its chunk is here:
 * the same thing that screen shows first itself (the clinic portal its loading line, the
 * intake a spinner), so nothing flashes in between.
 */
function Opening() {
  const t = useStrings(strings);
  const clinic = useLocation().pathname.startsWith("/clinic");

  if (clinic) {
    return <main className="mx-auto max-w-6xl px-4 pt-10 text-muted-foreground">{t.loading}</main>;
  }

  return (
    <main className="mx-auto grid max-w-md place-items-center px-4 pt-24 text-muted-foreground">
      <Icon icon={Loading03Icon} className="size-6 animate-spin" label={t.loading} />
    </main>
  );
}

/** The call screen, and behind it the next screen's script on its way. */
function CallFirst({ screen }: { screen: React.ReactNode }) {
  useEffect(preloadIntake, []);

  return screen;
}
