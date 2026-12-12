"use client";

import { motion } from "motion/react";

import { ChevronDown, KeyRound, LogOut, Smartphone } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { ThemeOptions } from "@/components/cms/theme-options";
import { displayNameOf, type AuthUser } from "@/lib/cms/client";

type AccountMenuProps = {
  user?: AuthUser | null;
  roles?: string[];
  onChangePassword: () => void;
  onSignOut: (allSessions?: boolean) => void;
};

export function AccountMenu({
  user,
  roles,
  onChangePassword,
  onSignOut,
}: AccountMenuProps) {
  const name = displayNameOf(user);
  const role = roles?.[0];
  const roleLabel =
    role === "ADMIN_SUPER"
      ? "Super admin"
      : role
        ? role
            .toLowerCase()
            .replaceAll("_", " ")
            .replace(/^./, (letter) => letter.toUpperCase())
        : "Administrator";
  const initials = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const phone = typeof user?.phone === "string" ? user.phone : null;
  const email = typeof user?.email === "string" ? user.email : null;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="group inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] py-1 pr-2.5 pl-1 text-left text-[var(--ink)] transition-colors hover:border-[#dedfd8] hover:bg-[var(--surface-hover)] data-[state=open]:border-[#f0cbbb] data-[state=open]:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
          aria-label="Open admin account"
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)]"
            aria-hidden="true"
          >
            {initials || "AD"}
          </span>
          <span className="hidden min-w-0 max-w-32 flex-col gap-0.5 min-[900px]:flex">
            <span className="truncate text-xs font-semibold leading-tight">
              {name}
            </span>
            <span className="truncate text-[10px] leading-tight text-[var(--muted)]">
              {roleLabel}
            </span>
          </span>
          <ChevronDown
            className="text-[var(--muted)] transition-transform group-data-[state=open]:rotate-180"
            size={14}
            aria-hidden="true"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          asChild
          className="account-menu"
          align="end"
          sideOffset={10}
          collisionPadding={12}
        >
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <DropdownMenu.Label className="account-menu-heading">
              <span className="account-menu-avatar" aria-hidden="true">
                {initials || "AD"}
              </span>
              <span className="account-menu-identity">
                <strong>{name}</strong>
                <small>Signed in</small>
              </span>
            </DropdownMenu.Label>
            {(phone || email || !!roles?.length) && (
              <div className="account-menu-details">
                {phone && (
                  <div>
                    <span>Phone</span>
                    <strong>{phone}</strong>
                  </div>
                )}
                {email && (
                  <div>
                    <span>Email</span>
                    <strong>{email}</strong>
                  </div>
                )}
                {!!roles?.length && (
                  <div>
                    <span>Role{roles.length === 1 ? "" : "s"}</span>
                    <strong>
                      {roles.map((r) => r.replaceAll("_", " ")).join(", ")}
                    </strong>
                  </div>
                )}
              </div>
            )}
            <ThemeOptions />
            <DropdownMenu.Separator className="account-menu-separator" />
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[var(--ink)] outline-none hover:bg-[var(--surface-hover)]"
              onSelect={onChangePassword}
            >
              <KeyRound size={15} strokeWidth={1.8} aria-hidden="true" />
              Change password
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="account-menu-signout"
              onSelect={() => onSignOut(false)}
            >
              <LogOut size={16} strokeWidth={1.8} aria-hidden="true" />
              Sign out
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-700 outline-none hover:bg-red-500/10 dark:text-red-300"
              onSelect={() => onSignOut(true)}
            >
              <Smartphone size={15} strokeWidth={1.8} aria-hidden="true" />
              Sign out all devices
            </DropdownMenu.Item>
          </motion.div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
