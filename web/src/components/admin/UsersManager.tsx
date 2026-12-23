"use client";

import { UserPlus } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { createUserAction, resetTotpAction, updateUserAction } from "@/actions/admin.actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionResult } from "@/lib/action-result";
import { fmtDate } from "@/lib/format";
import { ROLES, type AdminUser, type Role, type TotpSetup, type User } from "@/lib/types";

function RoleSelect({
  value,
  onChange,
  disabled,
  label,
}: {
  value: Role;
  onChange: (role: Role) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Select value={value} onValueChange={(role) => role && onChange(role as Role)} disabled={disabled}>
      <SelectTrigger aria-label={label} className="w-[160px]">
        <SelectValue>{value.replace("_", " ")}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {role.replace("_", " ")}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TotpPanel({ setup, onClose }: { setup: TotpSetup; onClose: () => void }) {
  return (
    <Card role="status">
      <CardHeader>
        <CardTitle>Two-factor setup for {setup.user.email}</CardTitle>
        <CardDescription>
          Shown only once. The user scans this code with an authenticator app; it is needed at every sign-in.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URI needs no optimization */}
        <img src={setup.qrSvgDataUri} alt="Authenticator QR code" className="size-44 rounded-lg bg-white p-2" />
        <div className="space-y-3">
          <div>
            <p className="text-xs text-muted-foreground">Or enter this key by hand</p>
            <code className="text-sm break-all">{setup.secret}</code>
          </div>
          <Button type="button" onClick={onClose}>
            Done, hide the code
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function UsersManager({ users, currentUser }: { users: AdminUser[]; currentUser: User }) {
  const canEdit = currentUser.role === "ADMIN";
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [newRole, setNewRole] = useState<Role>("VIEWER");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const run = <T,>(action: () => Promise<ActionResult<T>>, onSuccess?: (data: T) => void) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (result.ok) onSuccess?.(result.data);
      else setError(result.error.message);
    });

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "");
    run(
      () =>
        createUserAction({
          email: field("email"),
          fullName: field("fullName"),
          password: field("password"),
          role: newRole,
        }),
      (created) => {
        setSetup(created);
        setIsAdding(false);
        setNewRole("VIEWER");
      }
    );
  };

  return (
    <div className="space-y-6">
      {setup && <TotpPanel setup={setup} onClose={() => setSetup(null)} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Card className="gap-0 py-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <CardTitle>
              <h1>Users ({users.length})</h1>
            </CardTitle>
            {!canEdit && <CardDescription>Only an administrator can change users.</CardDescription>}
          </div>
          {canEdit && (
            <Button
              type="button"
              variant={isAdding ? "outline" : "default"}
              aria-expanded={isAdding}
              onClick={() => setIsAdding((v) => !v)}
            >
              <UserPlus /> {isAdding ? "Cancel" : "Add user"}
            </Button>
          )}
        </CardHeader>
        {isAdding && (
          <form
            onSubmit={create}
            className="grid grid-cols-1 items-end gap-3 border-b px-5 py-4 md:grid-cols-2 xl:grid-cols-5"
          >
            <div className="space-y-1.5">
              <Label htmlFor="new-name">Full name</Label>
              <Input id="new-name" name="fullName" maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-email">Email</Label>
              <Input id="new-email" name="email" type="email" autoComplete="off" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-password">Password (12+ characters)</Label>
              <Input
                id="new-password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
              />
            </div>
            <RoleSelect label="Role of the new user" value={newRole} onChange={setNewRole} />
            <Button type="submit" disabled={isPending}>
              Create user
            </Button>
          </form>
        )}
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                {["User", "Role", "Status", "Two-factor", "Created", ...(canEdit ? ["Actions"] : [])].map((label) => (
                  <TableHead key={label} className="px-4 py-3 text-xs uppercase">
                    {label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => {
                const isSelf = user.id === currentUser.id;
                return (
                  <TableRow key={user.id}>
                    <TableCell className="px-4 py-3">
                      <div className="font-medium">{user.fullName}</div>
                      <div className="text-xs text-muted-foreground">{user.email}</div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      {canEdit ? (
                        <RoleSelect
                          label={`Role of ${user.email}`}
                          value={user.role}
                          disabled={isSelf || isPending}
                          onChange={(role) => run(() => updateUserAction({ id: user.id, role }))}
                        />
                      ) : (
                        user.role.replace("_", " ")
                      )}
                    </TableCell>
                    <TableCell className="space-x-1 px-4 py-3">
                      <Badge variant={user.isActive ? "secondary" : "outline"}>
                        {user.isActive ? "Active" : "Deactivated"}
                      </Badge>
                      {user.lockedUntil && <Badge variant="destructive">Locked</Badge>}
                    </TableCell>
                    <TableCell className="px-4 py-3">{user.mfaEnabled ? "On" : "Off"}</TableCell>
                    <TableCell className="px-4 py-3 text-muted-foreground">{fmtDate(user.createdAt)}</TableCell>
                    {canEdit && (
                      <TableCell className="space-x-2 px-4 py-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSelf || isPending}
                          onClick={() => run(() => updateUserAction({ id: user.id, isActive: !user.isActive }))}
                        >
                          {user.isActive ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => {
                            const warning = `Reset two-factor for ${user.email}? The current code stops working and the user is signed out.`;
                            if (window.confirm(warning)) run(() => resetTotpAction(user.id), setSetup);
                          }}
                        >
                          Reset two-factor
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
