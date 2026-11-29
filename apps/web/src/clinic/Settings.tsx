import { Copy01Icon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent } from "@/components/ui/card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import { adminStrings } from "./adminStrings.ts";
import { useSessionLost } from "./sessionLost.ts";

type Loaded = InferResponseType<typeof api.clinic.settings.$get, 200>;

type Language = Loaded["settings"]["language"];

/** /clinic/settings: the clinic's name, report language, phone and time zone. */
export function Settings({ onSaved }: { onSaved: () => void }) {
  const t = useStrings(adminStrings);
  const [loaded, setLoaded] = useState<Loaded | "failed" | undefined>();
  const lost = useSessionLost();

  useEffect(() => {
    let live = true;

    api.clinic.settings.$get().then(
      async (response) => {
        if (!live) return;

        if (response.status === 401) lost();
        setLoaded(response.status === 200 ? await response.json() : "failed");
      },
      () => live && setLoaded("failed"),
    );

    return () => {
      live = false;
    };
  }, [lost]);

  const header = (
    <div className="mb-6 grid gap-1">
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t.settings}</h1>
      <p className="text-sm text-muted-foreground">{t.settingsHint}</p>
    </div>
  );

  let content = <Skeleton className="h-96" />;

  if (loaded === "failed") content = <p className="text-destructive">{t.loadFailed}</p>;

  if (loaded !== undefined && loaded !== "failed") {
    content = <SettingsForm loaded={loaded} onSaved={onSaved} />;
  }

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      {content}
    </div>
  );
}

/** The `code` of a refused save (`phone`, `timezone`), if the answer has one. */
async function errorCode(response: Response): Promise<string | undefined> {
  try {
    const body: { code?: string } = await response.json();

    return body.code;
  } catch {
    return undefined;
  }
}

function SettingsForm({ loaded, onSaved }: { loaded: Loaded; onSaved: () => void }) {
  const t = useStrings(adminStrings);
  const [name, setName] = useState(loaded.settings.name);
  const [language, setLanguage] = useState<Language>(loaded.settings.language);
  const [phone, setPhone] = useState(loaded.settings.phone ?? "");
  const [timezone, setTimezone] = useState(loaded.settings.timezone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const address = `${window.location.origin}/c/${loaded.settings.slug}`;

  const languageItems = [
    { value: "de" as const, label: t.german },
    { value: "en" as const, label: t.english },
  ];

  const zoneItems = loaded.timezones.map((zone) => ({
    value: zone,
    label: zone.replace("_", " "),
  }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);

    try {
      const response = await api.clinic.settings.$put({
        json: { name, language, phone: phone.trim() || null, timezone },
      });

      if (response.status === 200) {
        toast.success(t.saved, { id: "settings-saved" });
        onSaved();

        return;
      }

      setError((await errorCode(response)) === "phone" ? t.phoneInvalid : t.failed);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      toast.success(t.copied, { id: "copied" });
    } catch {
      toast.error(t.failed, { id: "copied" });
    }
  }

  return (
    <Card>
      <CardContent>
        <form className="grid gap-5" onSubmit={submit} data-testid="settings-form">
          <div className="grid gap-1.5">
            <Label htmlFor="settings-name">{t.clinicName}</Label>
            <Input
              id="settings-name"
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-language">{t.language}</Label>
            <NativeSelect
              id="settings-language"
              className="w-full"
              data-testid="language-select"
              value={language}
              onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "de")}
            >
              {languageItems.map((item) => (
                <NativeSelectOption key={item.value} value={item.value}>
                  {item.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-phone">{t.phone}</Label>
            <Input
              id="settings-phone"
              type="tel"
              autoComplete="off"
              value={phone}
              aria-describedby="settings-phone-hint"
              onChange={(event) => setPhone(event.target.value)}
            />
            <p id="settings-phone-hint" className="text-xs text-muted-foreground">
              {t.phoneHint}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-timezone">{t.timezone}</Label>
            <NativeSelect
              id="settings-timezone"
              className="w-full"
              data-testid="timezone-select"
              value={timezone}
              aria-describedby="settings-timezone-hint"
              onChange={(event) => setTimezone(event.target.value)}
            >
              {zoneItems.map((item) => (
                <NativeSelectOption key={item.value} value={item.value}>
                  {item.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p id="settings-timezone-hint" className="text-xs text-muted-foreground">
              {t.timezoneHint}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-address">{t.patientAddress}</Label>
            {/* On a narrow screen the address takes the row and Copy goes under it. */}
            <div className="flex flex-wrap gap-2">
              <Input
                id="settings-address"
                readOnly
                className="min-w-0 flex-1 basis-56"
                value={address}
                data-testid="patient-address"
                onFocus={(event) => event.target.select()}
              />
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                onClick={() => void copy()}
              >
                <Icon icon={Copy01Icon} />
                {t.copy}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t.patientAddressHint}</p>
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="justify-self-start"
            disabled={busy}
            data-testid="settings-save"
          >
            {busy ? t.saving : t.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
