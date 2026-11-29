import type { InferResponseType } from "hono/client";
import { useCallback, useEffect, useState } from "react";
import { Link, Route, Routes, useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api, onStaffSessionLost } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import { Appointments } from "./Appointments.tsx";
import { AppointmentView } from "./AppointmentView.tsx";
import { adminStrings } from "./adminStrings.ts";
import { Calendar } from "./Calendar.tsx";
import { DemoSwitcher } from "./DemoSwitcher.tsx";
import { allDoctors, type DoctorFilter, type Practice } from "./doctors.ts";
import { Members } from "./Members.tsx";
import { Settings } from "./Settings.tsx";
import { roleName, Shell, TopBar } from "./Shell.tsx";
import { SignIn } from "./SignIn.tsx";
import { SessionLost, useSessionLost } from "./sessionLost.ts";
import { strings } from "./strings.ts";

export type Staff = InferResponseType<typeof api.clinic.me.$get, 200>;

type Session = { state: "loading" } | { state: "signed-out" } | { state: "in"; staff: Staff };

/**
 * Everything under /clinic/: sign-in, the week calendar (home), the appointment list and one
 * appointment's report. Nothing here links outside /clinic.
 */
export function Clinic() {
  return (
    <Routes>
      <Route path="register" element={<ComingSoon />} />
      <Route path="*" element={<Portal />} />
    </Routes>
  );
}

/** The signed-in part; shows the sign-in form until a staff session exists. */
function Portal() {
  const t = useStrings(strings);
  const navigate = useNavigate();
  const [session, setSession] = useState<Session>({ state: "loading" });

  useEffect(() => {
    let live = true;

    api.clinic.me.$get().then(
      async (response) => {
        if (!live) return;

        if (response.status === 200) {
          setSession({ state: "in", staff: await response.json() });
        } else {
          setSession({ state: "signed-out" });
        }
      },
      () => live && setSession({ state: "signed-out" }),
    );

    return () => {
      live = false;
    };
  }, []);

  // Signed out only once the server says so: a failed request leaves the session valid, so the
  // page stays signed in and says it.
  const signOutFailed = t.signOutFailed;

  async function signOut() {
    try {
      const response = await api.clinic.logout.$post();

      if (!response.ok) throw new Error(`Sign-out failed (${response.status})`);
    } catch {
      toast.error(signOutFailed, { id: "sign-out-failed" });

      return;
    }

    setSession({ state: "signed-out" });
  }

  // The demo switcher starts a new session; the portal opens on that account's calendar, with
  // that account's own filter (SignedIn is keyed by the account), and a toast names it.
  function switched(staff: Staff) {
    setSession({ state: "in", staff });
    navigate("/clinic");
    toast.success(`${t.switchedTo} ${staff.name}`, {
      id: "account-switched",
      description: roleName(t, staff.role),
    });
  }

  // A request answered 401 (the account was removed, or its session ended): every page and the
  // patient data it held go at once, and the sign-in form shows.
  const sessionEnded = t.sessionEnded;

  const lost = useCallback(() => {
    setSession({ state: "signed-out" });
    toast(sessionEnded, { id: "session-ended" });
  }, [sessionEnded]);

  // Every clinic request passes through the API client, which reports a 401 here (api.ts).
  const signedIn = session.state === "in";

  useEffect(() => (signedIn ? onStaffSessionLost(lost) : undefined), [signedIn, lost]);

  const current = session.state === "in" ? session.staff.id : undefined;
  const demo = <DemoSwitcher current={current} onSignedIn={switched} />;

  if (session.state === "loading") {
    // The session answers in a few hundredths of a second: nothing to show, only to announce.
    return (
      <main aria-busy="true">
        <p className="sr-only" role="status">
          {t.loading}
        </p>
      </main>
    );
  }

  if (session.state === "signed-out") {
    return (
      <>
        <TopBar />
        <SignIn onSignedIn={(staff) => setSession({ state: "in", staff })} />
        {demo}
      </>
    );
  }

  return (
    <>
      {/* A new account, or a new role or doctor for this one, starts over with its own filter,
          and the pages drop whatever they still had in flight for the old scope. */}
      <SessionLost.Provider value={lost}>
        <SignedIn
          key={`${session.staff.id}:${session.staff.role}:${session.staff.doctorId ?? ""}`}
          staff={session.staff}
          onSignOut={signOut}
          onStaff={(staff) => setSession({ state: "in", staff })}
        />
      </SessionLost.Provider>
      {demo}
    </>
  );
}

function SignedIn({
  staff,
  onSignOut,
  onStaff,
}: {
  staff: Staff;
  onSignOut: () => void;
  onStaff: (staff: Staff) => void;
}) {
  const t = useStrings(strings);
  const admin = staff.role === "admin";
  const lost = useSessionLost();

  // After the clinic's settings are saved: the sidebar shows the new name at once.
  async function refreshStaff() {
    try {
      const response = await api.clinic.me.$get();

      if (response.status === 200) onStaff(await response.json());
    } catch {
      // The old name stays until the next page load.
    }
  }

  const [practice, setPractice] = useState<Practice | "failed" | undefined>();

  // A doctor's account gets only their own appointments from the server (clinic/access.ts on
  // the server), so it has no doctor chips; everyone else filters by doctor here.
  const [filter, setFilter] = useState<DoctorFilter>(allDoctors);
  const onFilter = staff.role === "doctor" ? undefined : setFilter;

  useEffect(() => {
    let live = true;

    api.clinic.doctors.$get().then(
      async (response) => {
        if (!live) return;

        if (response.status === 401) lost();
        setPractice(response.status === 200 ? await response.json() : "failed");
      },
      () => live && setPractice("failed"),
    );

    return () => {
      live = false;
    };
  }, [lost]);

  let content = <Skeleton className="h-96 rounded-2xl" />;

  if (practice === "failed") content = <p className="text-destructive">{t.loadFailed}</p>;

  if (practice !== undefined && practice !== "failed") {
    content = (
      <Routes>
        <Route
          index
          element={<Calendar practice={practice} filter={filter} onFilter={onFilter} />}
        />
        <Route
          path="appointments"
          element={<Appointments practice={practice} filter={filter} onFilter={onFilter} />}
        />
        <Route path="appointments/:id" element={<AppointmentView />} />
        <Route path="members" element={admin ? <Members /> : <AdminOnly />} />
        <Route
          path="settings"
          element={admin ? <Settings onSaved={() => void refreshStaff()} /> : <AdminOnly />}
        />
      </Routes>
    );
  }

  return (
    <Shell staff={staff} onSignOut={onSignOut}>
      {content}
    </Shell>
  );
}

/** Members and Settings for an account that isn't an admin (the server answers 403 too). */
function AdminOnly() {
  const t = useStrings(adminStrings);

  return (
    <p className="text-muted-foreground" data-testid="admins-only">
      {t.adminsOnly}
    </p>
  );
}

function ComingSoon() {
  const t = useStrings(strings);

  return (
    <>
      <TopBar />
      <main className="mx-auto max-w-md px-4 pt-10">
        <h1 className="text-2xl font-semibold tracking-tight">{t.comingSoonTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.comingSoon}</p>
        <Button
          className="mt-6 rounded-full"
          variant="outline"
          nativeButton={false}
          render={<Link to="/clinic" />}
        >
          {t.back}
        </Button>
      </main>
    </>
  );
}
