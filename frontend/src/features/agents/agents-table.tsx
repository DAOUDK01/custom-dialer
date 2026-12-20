"use client";

import { KeyRound, MoreHorizontal, Pencil, Plus, Power, PowerOff, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/auth-provider";
import type { UserView } from "@/features/auth/types";
import { useSetActive, useUsers, type UserFilters } from "./api";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { UserFormDialog } from "./user-form-dialog";

const STATUS_ITEMS = { all: "All statuses", active: "Active", inactive: "Inactive" };
const ROLE_ITEMS = { any: "All roles", AGENT: "SDRs", MANAGER: "Managers", ADMIN: "Admins" };

function formatDate(iso: string | null) {
  if (!iso) return "Never";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

export function AgentsTable() {
  const me = useCurrentUser();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<NonNullable<UserFilters["status"]>>("all");
  const [role, setRole] = useState<"any" | "AGENT" | "MANAGER" | "ADMIN">("any");
  const deferredSearch = useDeferredValue(search);

  const users = useUsers({ search: deferredSearch, status, role: role === "any" ? undefined : role });
  const setActive = useSetActive();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserView | undefined>();
  const [resetting, setResetting] = useState<UserView | null>(null);
  const [deactivating, setDeactivating] = useState<UserView | null>(null);

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };
  const openEdit = (u: UserView) => {
    setEditing(u);
    setFormOpen(true);
  };

  const toggleActive = async (u: UserView, active: boolean) => {
    try {
      await setActive.mutateAsync({ id: u.id, active });
      toast.success(active ? `${u.firstName} can sign in again` : `${u.firstName} was deactivated and signed out`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            className="bg-white pl-9"
            placeholder="Search name or email"
            aria-label="Search team members"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select items={ROLE_ITEMS} value={role} onValueChange={(v) => v && setRole(v as typeof role)}>
          <SelectTrigger className="w-full bg-white sm:w-36" aria-label="Filter by role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ROLE_ITEMS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select items={STATUS_ITEMS} value={status} onValueChange={(v) => v && setStatus(v as typeof status)}>
          <SelectTrigger className="w-full bg-white sm:w-36" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(STATUS_ITEMS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={openCreate}>
          <Plus aria-hidden />
          Add member
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">Phone</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isPending &&
              Array.from({ length: 4 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {users.isError && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-red-700" role="alert">
                  Could not load the team: {users.error.message}{" "}
                  <Button variant="link" className="h-auto p-0" onClick={() => void users.refetch()}>
                    Retry
                  </Button>
                </TableCell>
              </TableRow>
            )}

            {users.isSuccess && users.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                  {search || status !== "all" || role !== "any"
                    ? "No one matches these filters."
                    : "No team members yet. Add your first agent."}
                </TableCell>
              </TableRow>
            )}

            {users.data?.map((u) => {
              const isSelf = u.id === me.id;
              return (
                <TableRow key={u.id} className={u.isActive ? undefined : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">
                      {u.firstName} {u.lastName}
                      {isSelf && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{u.phone ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={u.role === "ADMIN" ? "default" : "secondary"}>
                      {u.role === "ADMIN" ? "Admin" : u.role === "MANAGER" ? "Manager" : "SDR"}
                    </Badge>
                    {u.team && <div className="mt-1 text-xs text-muted-foreground">{u.team.name}</div>}
                  </TableCell>
                  <TableCell>
                    {u.isActive ? (
                      <Badge variant="outline" className="border-emerald-600/30 bg-emerald-50 text-emerald-700">
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="outline">Inactive</Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {formatDate(u.lastLoginAt)}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" aria-label={`Actions for ${u.firstName} ${u.lastName}`} />}
                      >
                        <MoreHorizontal aria-hidden />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(u)}>
                          <Pencil aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setResetting(u)} disabled={isSelf}>
                          <KeyRound aria-hidden />
                          Reset password
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {u.isActive ? (
                          <DropdownMenuItem variant="destructive" disabled={isSelf} onClick={() => setDeactivating(u)}>
                            <PowerOff aria-hidden />
                            Deactivate
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => void toggleActive(u, true)}>
                            <Power aria-hidden />
                            Activate
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <UserFormDialog open={formOpen} onOpenChange={setFormOpen} user={editing} isSelf={editing?.id === me.id} />
      <ResetPasswordDialog user={resetting} onOpenChange={(o) => !o && setResetting(null)} />

      <AlertDialog open={!!deactivating} onOpenChange={(o) => !o && setDeactivating(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Deactivate {deactivating?.firstName} {deactivating?.lastName}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They are signed out immediately and cannot sign in until reactivated. Their records are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deactivating) void toggleActive(deactivating, false);
                setDeactivating(null);
              }}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
