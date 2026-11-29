import { type FormEvent, useEffect, useState } from "react";
import { useParams } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { api, failure } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import { tellOtherTabs } from "./sessionGeneration.ts";
import { strings } from "./signin-strings.ts";

type Peeked =
  | { kind: "loading" }
  | { kind: "good"; clinicName: string; phoneEnd: string; slug: string };

/** The token from the address's fragment, read once; the fragment then leaves the address. */
function takeToken(): string {
  const token = decodeURIComponent(window.location.hash.slice(1));

  if (window.location.hash) {
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }

  return token;
}

/** An expired or unknown link: the call screen, which says so (`?link=expired`). */
function toExpired(slug: string) {
  window.location.replace(`/c/${encodeURIComponent(slug)}?link=expired`);
}

/**
 * /c/:slug/sign-in#<token>: where a texted link lands. Opening the link signs nobody in; this
 * page names the clinic and the phone's last two digits, and Continue signs in. Then a full page
 * load of the call screen, as the link's own redirect was, so a patient who pressed Call first
 * goes straight on into the conversation (`tellmed.calling`).
 */
export function SignIn() {
  const { slug = "" } = useParams();
  const t = useStrings(strings);
  const [token] = useState(takeToken);
  const [peeked, setPeeked] = useState<Peeked>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      toExpired(slug);

      return;
    }

    api.patient.link.peek
      .$post({ json: { token } })
      .then(async (response) => {
        if (!response.ok) throw await failure(response);

        const answer = await response.json();

        if (answer.state !== "good" || answer.clinicName === null || answer.phoneEnd === null) {
          toExpired(answer.slug ?? slug);

          return;
        }

        setPeeked({
          kind: "good",
          clinicName: answer.clinicName,
          phoneEnd: answer.phoneEnd,
          slug: answer.slug ?? slug,
        });
      })
      .catch(() => toast.error(t.failed, { id: "sign-in-failed" }));
  }, [token, slug, t.failed]);

  async function proceed(event: FormEvent) {
    event.preventDefault();
    setBusy(true);

    try {
      const response = await api.patient.link.open.$post({ json: { token } });

      if (!response.ok) throw await failure(response);

      const answer = await response.json();

      if (answer.state !== "good") {
        toExpired(answer.slug ?? slug);

        return;
      }

      tellOtherTabs();
      window.location.replace(`/c/${encodeURIComponent(answer.slug)}`);
    } catch {
      toast.error(t.failed, { id: "sign-in-failed" });
      setBusy(false);
    }
  }

  if (peeked.kind === "loading") {
    return (
      <main className="mx-auto max-w-md px-4 pt-10">
        <p className="late text-pretty text-muted-foreground">{t.loading}</p>
      </main>
    );
  }

  return (
    <main
      className="mx-auto flex max-w-md flex-col px-4 pt-10 pb-[max(2rem,env(safe-area-inset-bottom))]"
      data-testid="sign-in"
    >
      <h1 className="text-center text-3xl font-semibold tracking-tight text-balance hyphens-auto [overflow-wrap:anywhere]">
        {peeked.clinicName}
      </h1>
      <form
        className="enter mt-8 grid gap-4 rounded-xl bg-card p-5 shadow-sm ring-1 ring-foreground/6"
        onSubmit={proceed}
      >
        <p className="text-lg text-pretty" data-testid="sign-in-question">
          {t.question.replace("{clinic}", peeked.clinicName).replace("{end}", peeked.phoneEnd)}
        </p>
        <p className="text-base text-pretty text-muted-foreground">{t.note}</p>
        <Button type="submit" size="lg" disabled={busy} data-testid="sign-in-continue">
          {busy ? t.signingIn : t.continue}
        </Button>
      </form>
    </main>
  );
}
