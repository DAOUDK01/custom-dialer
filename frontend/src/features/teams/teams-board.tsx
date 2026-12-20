"use client";

import { Loader2, Pencil, Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUsers } from "@/features/agents/api";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useAddMembers, useDeleteTeam, useRemoveMember, useSaveTeam, useTeams, type TeamView } from "./api";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

/** Admins create teams, pick managers and move SDRs; managers see their own teams. */
export function TeamsBoard() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const teams = useTeams();
  const [editing, setEditing] = useState<TeamView | "new" | null>(null);
  const [adding, setAdding] = useState<TeamView | null>(null);
  const remove = useDeleteTeam();
  const removeMember = useRemoveMember();

  if (teams.isPending) {
    return <Loader2 className="mx-auto mt-10 animate-spin text-muted-foreground" aria-label="Loading" />;
  }
  if (teams.isError) return <p className="text-sm text-red-700">{errorMessage(teams.error)}</p>;

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="flex justify-end">
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New team
          </Button>
        </div>
      )}

      {teams.data.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {isAdmin ? "No teams yet. Create one and give it a manager." : "You don't lead any team yet. Ask an admin to assign you one."}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {teams.data.map((team) => (
          <Card key={team.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">{team.name}</CardTitle>
                <CardDescription>
                  {team.manager ? `Manager: ${team.manager.firstName} ${team.manager.lastName}` : "No manager"}
                  {team.description ? ` · ${team.description}` : ""}
                </CardDescription>
              </div>
              {isAdmin && (
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label={`Add SDRs to ${team.name}`} onClick={() => setAdding(team)}>
                    <UserPlus aria-hidden />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${team.name}`} onClick={() => setEditing(team)}>
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Delete ${team.name}`}
                    onClick={() =>
                      remove.mutate(team.id, {
                        onSuccess: () => toast.success(`${team.name} deleted; its SDRs are now without a team`),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {team.members.length === 0 ? (
                <p className="text-sm text-muted-foreground">No SDRs in this team.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {team.members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                      <span className={m.isActive ? undefined : "opacity-60"}>
                        {m.firstName} {m.lastName}
                        <span className="ml-2 text-xs text-muted-foreground">{m.email}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        {!m.isActive && <Badge variant="outline">Inactive</Badge>}
                        {isAdmin && (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={`Remove ${m.firstName} from ${team.name}`}
                            onClick={() =>
                              removeMember.mutate({ id: team.id, userId: m.id }, { onError: (e) => toast.error(errorMessage(e)) })
                            }
                          >
                            <UserMinus aria-hidden />
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {isAdmin && (
        <>
          <TeamDialog team={editing} onClose={() => setEditing(null)} />
          <AddMembersDialog team={adding} onClose={() => setAdding(null)} />
        </>
      )}
    </div>
  );
}

function TeamDialog({ team, onClose }: { team: TeamView | "new" | null; onClose: () => void }) {
  const existing = team && team !== "new" ? team : null;
  return (
    <Dialog open={team !== null} onOpenChange={(o) => !o && onClose()}>
      {team !== null && <TeamForm key={existing?.id ?? "new"} existing={existing} onClose={onClose} />}
    </Dialog>
  );
}

function TeamForm({ existing, onClose }: { existing: TeamView | null; onClose: () => void }) {
  const save = useSaveTeam();
  const managers = useUsers({ role: "MANAGER", status: "active" });
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [managerId, setManagerId] = useState(existing?.managerId ?? "");

  const managerItems = {
    "": "No manager",
    ...Object.fromEntries((managers.data ?? []).map((m) => [m.id, `${m.firstName} ${m.lastName}`])),
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: existing?.id, payload: { name: name.trim(), description: description.trim() || null, managerId: managerId || null } },
      {
        onSuccess: () => {
          toast.success(existing ? "Team updated" : "Team created");
          onClose();
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{existing ? "Edit team" : "New team"}</DialogTitle>
          <DialogDescription>The manager sees this team&apos;s leads, calls, tasks and performance.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="team-name">Name</FieldLabel>
              <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
            </Field>
            <Field>
              <FieldLabel htmlFor="team-desc">Description (optional)</FieldLabel>
              <Input id="team-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} />
            </Field>
            <Field>
              <FieldLabel>Manager</FieldLabel>
              <Select items={managerItems} value={managerId} onValueChange={(v) => setManagerId(v ?? "")}>
                <SelectTrigger className="w-full" aria-label="Manager">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(managerItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !name.trim()}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </>
  );
}

function AddMembersDialog({ team, onClose }: { team: TeamView | null; onClose: () => void }) {
  return (
    <Dialog open={team !== null} onOpenChange={(o) => !o && onClose()}>
      {team && <AddMembersForm key={team.id} team={team} onClose={onClose} />}
    </Dialog>
  );
}

function AddMembersForm({ team, onClose }: { team: TeamView; onClose: () => void }) {
  const agents = useUsers({ role: "AGENT", status: "active" });
  const add = useAddMembers();
  const [selected, setSelected] = useState<string[]>([]);
  const candidates = (agents.data ?? []).filter((a) => a.teamId !== team.id);

  return (
    <>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add SDRs to {team.name}</DialogTitle>
          <DialogDescription>An SDR belongs to one team; adding moves them out of their current team.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-80 divide-y overflow-y-auto text-sm">
          {candidates.length === 0 && <li className="py-4 text-muted-foreground">No other active SDRs.</li>}
          {candidates.map((a) => (
            <li key={a.id}>
              <label className="flex items-center gap-3 py-2">
                <input
                  type="checkbox"
                  className="size-4 accent-indigo-600"
                  checked={selected.includes(a.id)}
                  onChange={(e) => setSelected((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))}
                />
                <span>
                  {a.firstName} {a.lastName}
                  <span className="ml-2 text-xs text-muted-foreground">{a.team ? `in ${a.team.name}` : "no team"}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={selected.length === 0 || add.isPending}
            onClick={() =>
              add.mutate(
                { id: team.id, userIds: selected },
                {
                  onSuccess: () => {
                    toast.success(`${selected.length} SDR(s) added`);
                    onClose();
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                },
              )
            }
          >
            Add {selected.length || ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </>
  );
}
