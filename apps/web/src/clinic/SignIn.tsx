import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { LogoMark } from "@/components/Logo.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { api } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import type { Staff } from "./Clinic.tsx";
import { strings } from "./strings.ts";

export function SignIn({ onSignedIn }: { onSignedIn: (staff: Staff) => void }) {
  const t = useStrings(strings);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);

    try {
      const response = await api.clinic.login.$post({ json: { email, password } });

      if (response.status === 200) {
        onSignedIn(await response.json());

        return;
      }

      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 pt-10 pb-10">
      <Card>
        <CardHeader>
          <LogoMark className="mb-2 size-10" />
          <CardTitle className="text-xl font-semibold tracking-tight">
            <h1>{t.signInTitle}</h1>
          </CardTitle>
          <CardDescription>{t.signInHint}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-1.5">
              <Label htmlFor="clinic-email">{t.email}</Label>
              <Input
                id="clinic-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="clinic-password">{t.password}</Label>
              <Input
                id="clinic-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {failed && <p className="text-sm text-destructive">{t.wrongLogin}</p>}
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? t.signingIn : t.signIn}
            </Button>
          </form>
        </CardContent>
      </Card>
      <p className="mt-3 text-center text-sm">
        <Link
          className="inline-block rounded-full px-3 py-3 text-muted-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          to="/clinic/register"
        >
          {t.register}
        </Link>
      </p>
    </main>
  );
}
