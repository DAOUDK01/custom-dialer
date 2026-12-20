"use client";

import {
  BarChart3,
  Building2,
  CalendarDays,
  FileText,
  Grid3x3,
  ListTodo,
  Phone,
  Kanban,
  LayoutDashboard,
  LogOut,
  Network,
  PhoneCall,
  Settings,
  Sheet,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth, useCurrentUser } from "@/features/auth/auth-provider";
import { ROLE_LABELS, type UserRole } from "@/features/auth/types";
import { NotificationsBell } from "@/features/tasks/notifications-bell";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Only screens that exist are listed; more appear as each phase ships. */
const NAV: Record<UserRole, NavItem[]> = {
  ADMIN: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
    { href: "/leads", label: "Lead Lists", icon: Sheet },
    { href: "/opportunities", label: "Opportunities", icon: Kanban },
    { href: "/dialer", label: "Dialer", icon: Grid3x3 },
    { href: "/tasks", label: "Tasks", icon: ListTodo },
    { href: "/calendar", label: "Calendar", icon: CalendarDays },
    { href: "/scripts", label: "Scripts", icon: FileText },
    { href: "/teams", label: "Teams", icon: Network },
    { href: "/phone-numbers", label: "Phone Numbers", icon: Phone },
    { href: "/reports", label: "Reports", icon: BarChart3 },
    { href: "/admin/agents", label: "Users", icon: Users },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  MANAGER: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/leads", label: "Lead Lists", icon: Sheet },
    { href: "/opportunities", label: "Opportunities", icon: Kanban },
    { href: "/dialer", label: "Dialer", icon: Grid3x3 },
    { href: "/tasks", label: "Tasks", icon: ListTodo },
    { href: "/calendar", label: "Calendar", icon: CalendarDays },
    { href: "/scripts", label: "Scripts", icon: FileText },
    { href: "/teams", label: "Teams", icon: Network },
    { href: "/phone-numbers", label: "Phone Numbers", icon: Phone },
    { href: "/reports", label: "Reports", icon: BarChart3 },
    { href: "/settings", label: "Settings", icon: Settings },
  ],
  AGENT: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/leads", label: "Lead Lists", icon: Sheet },
    { href: "/opportunities", label: "Opportunities", icon: Kanban },
    { href: "/dialer", label: "Dialer", icon: Grid3x3 },
    { href: "/tasks", label: "Tasks", icon: ListTodo },
    { href: "/calendar", label: "Calendar", icon: CalendarDays },
    { href: "/scripts", label: "Scripts", icon: FileText },
  ],
};

function isActive(pathname: string, href: string) {
  return href === "/admin" || href === "/dashboard" ? pathname === href : pathname.startsWith(href);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const user = useCurrentUser();
  const pathname = usePathname();
  const items = [...NAV[user.role], { href: "/profile", label: "Profile", icon: UserRound }];

  return (
    <div className="flex min-h-screen flex-1">
      {/* Sidebar: desktop & tablet landscape */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-slate-950 text-slate-300 md:flex">
        <div className="flex items-center gap-2 px-5 py-5 text-white">
          <div className="rounded-lg bg-indigo-500 p-1.5">
            <PhoneCall className="size-4" aria-hidden />
          </div>
          <span className="flex-1 font-semibold tracking-tight">Business Dialer</span>
          <NotificationsBell />
        </div>
        <div className="mx-3 mb-4 flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs">
          <Building2 className="size-3.5 shrink-0 text-slate-500" aria-hidden />
          <span className="truncate" title={user.company.name}>
            {user.company.name}
          </span>
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1 px-3">
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  active ? "bg-slate-800 text-white" : "hover:bg-slate-900 hover:text-white",
                )}
              >
                <item.icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <UserMenu />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar: small screens */}
        <header className="flex items-center justify-between gap-2 border-b bg-slate-950 px-4 py-3 text-white md:hidden">
          <div className="flex items-center gap-2">
            <PhoneCall className="size-4" aria-hidden />
            <span className="text-sm font-semibold">Business Dialer</span>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={cn(
                  "rounded-md px-2 py-1 text-xs",
                  isActive(pathname, item.href) ? "bg-slate-800" : "text-slate-300",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <NotificationsBell />
          <UserMenu compact />
        </header>

        <main className="flex-1 bg-slate-50 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}

function initials(first: string, last: string) {
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

function UserMenu({ compact = false }: { compact?: boolean }) {
  const user = useCurrentUser();
  const { logout } = useAuth();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-slate-900 focus-visible:ring-2 focus-visible:ring-indigo-400",
          compact && "w-auto p-1",
        )}
        aria-label="Account menu"
      >
        <Avatar className="size-8">
          <AvatarFallback className="bg-indigo-500 text-xs text-white">
            {initials(user.firstName, user.lastName)}
          </AvatarFallback>
        </Avatar>
        {!compact && (
          <span className="min-w-0">
            <span className="block truncate text-sm text-white">
              {user.firstName} {user.lastName}
            </span>
            <span className="block truncate text-xs text-slate-500">
              {ROLE_LABELS[user.role]}
            </span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={compact ? "bottom" : "top"} className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/profile" />}>
          <UserRound aria-hidden />
          Profile
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => void logout()}>
          <LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
