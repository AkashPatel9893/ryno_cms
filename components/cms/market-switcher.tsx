"use client";

import { ChevronDown, MapPin } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useWorkspace } from "@/lib/cms/workspace-context";

/** Global market selector powered by `GET /admin/workspace` (no `pricing.manage` call needed). */
export function MarketSwitcher() {
  const { markets, activeMarket, setMarketId } = useWorkspace();

  if (!markets.length || !activeMarket) return null;

  if (markets.length === 1) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)]"
        title={`${activeMarket.name} (${activeMarket.code}) · ${activeMarket.currency}`}
      >
        <MapPin
          size={13}
          className="text-[var(--accent-text)]"
          aria-hidden="true"
        />
        <span>{activeMarket.name}</span>
      </span>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
          aria-label={`Active market: ${activeMarket.name}`}
        >
          <MapPin
            size={13}
            className="text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <span className="max-w-28 truncate">{activeMarket.name}</span>
          <ChevronDown
            size={13}
            className="text-[var(--muted)]"
            aria-hidden="true"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-[100] w-60 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1.5 text-[var(--ink)] shadow-[0_16px_44px_#17181224,0_2px_8px_#1718120a]"
        >
          <DropdownMenu.Label className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Operating market
          </DropdownMenu.Label>
          {markets.map((market) => {
            const selected = market.id === activeMarket.id;
            return (
              <DropdownMenu.Item
                key={market.id}
                onSelect={() => setMarketId(market.id)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs outline-none ${
                  selected
                    ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]"
                    : "hover:bg-[var(--surface-hover)]"
                }`}
              >
                <span className="min-w-0 truncate">
                  {market.name}
                  <span className="ml-1.5 text-[10px] font-normal text-[var(--muted)]">
                    {market.code} · {market.currency}
                  </span>
                </span>
                {!market.is_active && (
                  <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                    Inactive
                  </span>
                )}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
