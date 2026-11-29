import { Copy01Icon, Delete02Icon, UserAdd01Icon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent } from "@/components/ui/card.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import { adminStrings } from "./adminStrings.ts";
import type { Staff } from "./Clinic.tsx";
import { roleName } from "./Shell.tsx";
import { useSessionLost } from "./sessionLost.ts";
import { strings } from "./strings.ts";

type List = InferResponseType<typeof api.clinic.members.$get, 200>;

type Member = List["members"][number];

type Doctor = List["doctors"][number];

type Role = Staff["role"];

const roles: Role[] = ["admin", "reception", "doctor"];

type AdminText = ReturnType<typeof useAdminText>;

function useAdminText() {
  return { ...useStrings(strings), ...useStrings(adminStrings) };
}

/** On a phone a button is 44 px tall, a finger's width; with a mouse it keeps its usual height. */
const touch = "max-md:h-11";

/** A dialog never grows past the window: on a short one (a zoomed page) it scrolls inside. */
const dialogFits = "max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain sm:max-w-md";

/** The server's refusal as a line in the current language. */
async function refusalLine(response: Response, t: AdminText): Promise<string> {
  try {
    const body: { code?: string } = await response.json();

    switch (body.code) {
      case "self":
        return t.refused_self;
      case "last_admin":
        return t.refused_last_admin;
      case "not_admin":
        return t.refused_not_admin;
      case "doctor_required":
        return t.refused_doctor_required;
      case "doctor_unknown":
        return t.refused_doctor_unknown;
      case "doctor_taken":
        return t.refused_doctor_taken;
      case "email_taken":
        return t.refused_email_taken;
      default:
        return t.failed;
    }
  } catch {
    return t.failed;
  }
}

/** /clinic/members: the clinic's accounts; the admin adds, changes and removes them. */
export function Members() {
  const t = useAdminText();
  const [list, setList] = useState<List | "failed" | undefined>();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Member | undefined>();
  const [added, setAdded] = useState<{ name: string; password: string } | undefined>();
  // The account whose role was just saved: its new row takes the focus back (a saved change
  // remounts the row, and a keyboard user would otherwise start again from the top).
  const [changed, setChanged] = useState<string | undefined>();
  const lost = useSessionLost();

  const load = useCallback(async () => {
    try {
      const response = await api.clinic.members.$get();

      if (response.status === 401) lost();
      setList(response.status === 200 ? await response.json() : "failed");
    } catch {
      setList("failed");
    }
  }, [lost]);

  useEffect(() => {
    void load();
  }, [load]);

  const header = (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t.members}</h1>
        <p className="text-sm text-muted-foreground">{t.membersHint}</p>
      </div>
      <Button
        size="lg"
        className="max-w-full shrink"
        data-testid="add-member"
        onClick={() => setAdding(true)}
      >
        <Icon icon={UserAdd01Icon} />
        {t.addMember}
      </Button>
    </div>
  );

  if (list === undefined) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (list === "failed") {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <p className="text-destructive">{t.loadFailed}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      {header}
      <Card className="py-0">
        <CardContent className="px-0">
          <ul className="divide-y" data-testid="members">
            {list.members.map((member) => (
              <MemberRow
                // A saved change remounts the row, so its pickers start from the stored values.
                key={`${member.id}:${member.role}:${member.doctorId ?? ""}`}
                member={member}
                you={member.id === list.you}
                refocus={member.id === changed}
                doctors={list.doctors}
                onSaved={() => {
                  // One id: a second change updates the toast instead of stacking another.
                  toast.success(t.roleSaved, { id: "member-saved" });
                  setChanged(member.id);
                  void load();
                }}
                onRemove={() => setRemoving(member)}
              />
            ))}
          </ul>
        </CardContent>
      </Card>

      <AddMember
        open={adding}
        doctors={list.doctors}
        onClose={() => setAdding(false)}
        onAdded={(name, password) => {
          setAdding(false);
          setAdded({ name, password });
          void load();
        }}
      />
      <RemoveMember
        member={removing}
        onClose={() => setRemoving(undefined)}
        onRemoved={() => {
          setRemoving(undefined);
          toast.success(t.removed, { id: "member-saved" });
          void load();
        }}
      />
      <NewPassword added={added} onClose={() => setAdded(undefined)} />
    </div>
  );
}

/** A role from a select's value. */
function asRole(value: string): Role | undefined {
  return roles.find((role) => role === value);
}

/**
 * One account. Its role is a select that saves when changed. Changing it to Doctor asks which
 * doctor in a second select and saves once one is picked; a doctor account keeps its doctor and
 * shows no second select. A refusal goes back to the stored role.
 */
function MemberRow({
  member,
  you,
  refocus,
  doctors,
  onSaved,
  onRemove,
}: {
  member: Member;
  you: boolean;
  refocus: boolean;
  doctors: Doctor[];
  onSaved: () => void;
  onRemove: () => void;
}) {
  const t = useAdminText();
  const [role, setRole] = useState<Role>(member.role);
  const [busy, setBusy] = useState(false);
  const roleSelect = useRef<HTMLSelectElement>(null);

  // Mounted again after its own change was saved: the focus goes back to the role select,
  // unless the user has already moved on to another control.
  useEffect(() => {
    const active = document.activeElement;

    if (refocus && (active === null || active === document.body)) roleSelect.current?.focus();
  }, [refocus]);

  // An account that becomes a doctor's takes a doctor that has no account yet. A doctor account
  // keeps its doctor: the row asks for one only while the role is being changed to Doctor.
  const free = doctors.filter((d) => d.accountId === null);
  const picking = role === "doctor" && member.role !== "doctor";
  const doctorDisabled = member.role !== "doctor" && free.length === 0;
  // Named only when the account's own name doesn't already say whose appointments it sees.
  const linked = member.role === "doctor" && member.doctorName !== member.name;

  async function save(next: Role, doctorId: string | null) {
    setBusy(true);

    try {
      const response = await api.clinic.members[":id"].$patch({
        param: { id: member.id },
        json: { role: next, doctorId },
      });

      if (response.status === 200) {
        onSaved();

        return;
      }

      toast.error(await refusalLine(response, t), { id: "member-refused" });
      setRole(member.role);
    } catch {
      toast.error(t.failed, { id: "member-refused" });
      setRole(member.role);
    } finally {
      setBusy(false);
    }
  }

  function pickRole(value: string) {
    const next = asRole(value);

    if (!next) return;
    setRole(next);

    // Back to the stored role, or a doctor still to pick: nothing to save yet.
    if (next === member.role || next === "doctor") return;
    void save(next, null);
  }

  return (
    <li
      className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 md:px-6"
      data-member={member.id}
      data-role={member.role}
      data-email={member.email}
    >
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="min-w-0 wrap-anywhere">{member.name}</span>
          {you && <Badge variant="secondary">{t.you}</Badge>}
        </p>
        {/* In full: an address cut short can't be told from its neighbour or read out. */}
        <p className="text-sm text-muted-foreground wrap-anywhere">{member.email}</p>
        {linked && member.doctorName && (
          <p className="text-sm text-muted-foreground wrap-anywhere" data-testid="member-doctor">
            {t.seesDoctor} {member.doctorName}
          </p>
        )}
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <NativeSelect
          ref={roleSelect}
          className="w-36"
          data-testid="role-select"
          aria-label={`${t.role}: ${member.name}`}
          value={role}
          disabled={you || busy}
          onChange={(event) => pickRole(event.target.value)}
        >
          {roles.map((value) => (
            <NativeSelectOption
              key={value}
              value={value}
              disabled={value === "doctor" && doctorDisabled}
            >
              {roleName(t, value)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {picking && (
          <NativeSelect
            className="min-w-0 flex-1 basis-36 sm:w-48 sm:flex-none"
            data-testid="doctor-select"
            aria-label={`${t.doctor}: ${member.name}`}
            value=""
            disabled={busy}
            onChange={(event) => event.target.value && void save("doctor", event.target.value)}
          >
            <NativeSelectOption value="" disabled>
              {t.pickDoctor}
            </NativeSelectOption>
            {free.map((doctor) => (
              <NativeSelectOption key={doctor.id} value={doctor.id}>
                {doctor.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <Button
          variant="destructive"
          className={touch}
          data-testid="remove-member"
          onClick={onRemove}
        >
          <Icon icon={Delete02Icon} />
          {t.remove}
        </Button>
      </div>
    </li>
  );
}

/** The role picker, and the doctor picker under it for a doctor account. */
function RoleFields({
  role,
  doctorId,
  doctors,
  onRole,
  onDoctor,
}: {
  role: Role;
  doctorId: string | null;
  doctors: Doctor[];
  onRole: (role: Role) => void;
  onDoctor: (id: string) => void;
}) {
  const t = useAdminText();

  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="member-role">{t.role}</Label>
        <NativeSelect
          id="member-role"
          className="w-full"
          data-testid="role-select"
          value={role}
          onChange={(event) => {
            const next = asRole(event.target.value);

            if (next) onRole(next);
          }}
        >
          {roles.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {roleName(t, value)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {role === "doctor" && (
        <div className="grid gap-1.5">
          <Label htmlFor="member-doctor">{t.doctor}</Label>
          {doctors.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="no-free-doctor">
              {t.noFreeDoctor}
            </p>
          ) : (
            <NativeSelect
              id="member-doctor"
              className="w-full"
              data-testid="doctor-select"
              value={doctorId ?? ""}
              onChange={(event) => event.target.value && onDoctor(event.target.value)}
            >
              <NativeSelectOption value="" disabled>
                {t.pickDoctor}
              </NativeSelectOption>
              {doctors.map((doctor) => (
                <NativeSelectOption key={doctor.id} value={doctor.id}>
                  {doctor.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </div>
      )}
    </>
  );
}

function AddMember({
  open,
  doctors,
  onClose,
  onAdded,
}: {
  open: boolean;
  doctors: Doctor[];
  onClose: () => void;
  onAdded: (name: string, password: string) => void;
}) {
  const t = useAdminText();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("reception");
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // A new account can only take a doctor that has none yet.
  const free = doctors.filter((d) => d.accountId === null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setEmail("");
    setRole("reception");
    setDoctorId(null);
    setError(undefined);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);

    try {
      const response = await api.clinic.members.$post({
        json: { name, email, role, doctorId: role === "doctor" ? doctorId : null },
      });

      if (response.status === 201) {
        const body = await response.json();

        onAdded(body.member.name, body.password);

        return;
      }

      setError(await refusalLine(response, t));
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={dialogFits} data-testid="add-member-dialog">
        <DialogHeader>
          <DialogTitle>{t.addMember}</DialogTitle>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-1.5">
            <Label htmlFor="member-name">{t.name}</Label>
            <Input
              id="member-name"
              required
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="member-email">{t.email}</Label>
            <Input
              id="member-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <RoleFields
            role={role}
            doctorId={doctorId}
            doctors={free}
            onRole={setRole}
            onDoctor={setDoctorId}
          />
          {error && (
            <p className="text-sm text-destructive" role="alert" data-testid="refusal">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className={touch} onClick={onClose}>
              {t.cancel}
            </Button>
            <Button type="submit" className={touch} disabled={busy} data-testid="add-member-submit">
              {busy ? t.adding : t.add}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveMember({
  member,
  onClose,
  onRemoved,
}: {
  member: Member | undefined;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const t = useAdminText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (member) setError(undefined);
  }, [member]);

  async function remove() {
    if (!member) return;
    setBusy(true);
    setError(undefined);

    try {
      const response = await api.clinic.members[":id"].$delete({ param: { id: member.id } });

      if (response.status === 200) {
        onRemoved();

        return;
      }

      setError(await refusalLine(response, t));
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={member !== undefined} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={dialogFits} data-testid="remove-member-dialog">
        <DialogHeader>
          <DialogTitle>{t.removeTitle}</DialogTitle>
          <DialogDescription>
            {t.removeHint.replace("{name}", member?.name ?? "")}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p className="text-sm text-destructive" role="alert" data-testid="refusal">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" className={touch} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            variant="destructive"
            className={touch}
            disabled={busy}
            data-testid="remove-member-confirm"
            onClick={() => void remove()}
          >
            {busy ? t.removing : t.remove}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The first password, shown once to pass on. */
function NewPassword({
  added,
  onClose,
}: {
  added: { name: string; password: string } | undefined;
  onClose: () => void;
}) {
  const t = useAdminText();

  async function copy() {
    if (!added) return;

    try {
      await navigator.clipboard.writeText(added.password);
      toast.success(t.copied, { id: "copied" });
    } catch {
      toast.error(t.failed, { id: "copied" });
    }
  }

  return (
    <Dialog open={added !== undefined} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={dialogFits} data-testid="new-password-dialog">
        <DialogHeader>
          <DialogTitle>{t.addedTitle}</DialogTitle>
          <DialogDescription>{t.addedHint.replace("{name}", added?.name ?? "")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="new-password">{t.password}</Label>
          <div className="flex gap-2">
            <Input
              id="new-password"
              readOnly
              className="font-mono"
              value={added?.password ?? ""}
              data-testid="new-password"
              onFocus={(event) => event.target.select()}
            />
            <Button variant="outline" className={touch} onClick={() => void copy()}>
              <Icon icon={Copy01Icon} />
              {t.copy}
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button className={touch} onClick={onClose} data-testid="new-password-done">
            {t.done}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
