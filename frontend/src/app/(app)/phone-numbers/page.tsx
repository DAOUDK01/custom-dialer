"use client";

import { RoleGate } from "@/components/role-gate";
import { NumbersBoard } from "@/features/phone-numbers/numbers-board";

export default function PhoneNumbersPage() {
  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Phone Numbers</h1>
          <p className="text-sm text-muted-foreground">Caller-ID numbers, who uses them, and what they cost.</p>
        </header>
        <NumbersBoard />
      </div>
    </RoleGate>
  );
}
