"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import {
  label,
  useApi,
  useWorkspace,
  type Order,
  type Page,
} from "@/lib/cms/client";
import { openRecord, type RecordKind } from "@/lib/cms/open-record";
import { navGroups } from "@/components/cms/navigation";
import type { Driver } from "@/features/partners/components/driver-pills";
import type { Customer } from "@/features/customers/components/customer-side-panel";

type Result = {
  key: string;
  group: string;
  title: string;
  detail: string;
  go: () => void;
};

/** Results per kind of record. */
const LIMIT = 5;

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/** "Search ⌘K" in the top bar; opens the search box. Ctrl+K or ⌘K opens it from anywhere. */
export function CommandSearch() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        className="search-trigger"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Search orders, drivers and customers (⌘K)"
      >
        <Search size={15} aria-hidden="true" />
        <span className="search-trigger-text">Search</span>
        <kbd>⌘K</kbd>
      </button>
      {open && <SearchDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { loaded, can, canAny } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const q = useDebounced(text.trim(), 250);
  const ready = q.length >= 2;
  const enc = encodeURIComponent(q);

  const canOrders = loaded && can("orders.manage");
  const canDrivers = loaded && can("drivers.manage");
  const canCustomers = loaded && can("customers.manage");
  const looksLikeOrderNumber = /^ORD-[A-Z0-9-]+$/i.test(q);

  // Separate permission-gated queries so missing one permission never crashes search.
  const ordersRes = useApi<[Page<Order>]>(
    ready ? [`/admin/order-register?q=${enc}&limit=${LIMIT}`] : [],
    ready && canOrders,
  );
  const exactOrderRes = useApi<[{ id: string; order_number: string }]>(
    looksLikeOrderNumber
      ? [`/admin/orders/by-number/${encodeURIComponent(q.toUpperCase())}`]
      : [],
    looksLikeOrderNumber && canOrders,
  );
  const driversRes = useApi<[Page<Driver>]>(
    ready ? [`/admin/drivers?q=${enc}&limit=${LIMIT}`] : [],
    ready && canDrivers,
  );
  const customersRes = useApi<[Page<Customer>]>(
    ready ? [`/admin/customers?q=${enc}&limit=${LIMIT}`] : [],
    ready && canCustomers,
  );

  useEffect(() => {
    input.current?.focus();
  }, []);

  const results = useMemo<Result[]>(() => {
    const open = (kind: RecordKind, row: unknown, slug: string) => () => {
      openRecord(kind, row);
      router.push("/" + slug);
      onClose();
    };
    const needle = text.trim().toLowerCase();
    const screens: Result[] = needle
      ? navGroups
          .flatMap((g) => g.items)
          .filter(
            (i) =>
              (!loaded || canAny(...i.requiredPerms)) &&
              i.label.toLowerCase().includes(needle),
          )
          .map((i) => ({
            key: "screen-" + i.slug,
            group: "Screens",
            title: i.label,
            detail: "Open screen",
            go: () => {
              router.push("/" + i.slug);
              onClose();
            },
          }))
      : [];
    if (!ready) return screens;

    const orderItems = ordersRes.data?.[0]?.items ?? [];
    const seenOrderIds = new Set(orderItems.map((o) => o.id));
    const exactOrder = exactOrderRes.data?.[0];
    const exactOrderResults: Result[] =
      exactOrder?.id && !seenOrderIds.has(exactOrder.id)
        ? [
            {
              key: "order-exact-" + exactOrder.id,
              group: "Orders",
              title: exactOrder.order_number,
              detail: "Exact order match (all dates)",
              go: () => {
                router.push(
                  `/orders?order_id=${encodeURIComponent(exactOrder.id)}&q=${encodeURIComponent(exactOrder.order_number)}`,
                );
                onClose();
              },
            },
          ]
        : [];

    const driverItems = driversRes.data?.[0]?.items ?? [];
    const customerItems = customersRes.data?.[0]?.items ?? [];

    return [
      ...screens,
      ...exactOrderResults,
      ...orderItems.map((o) => ({
        key: "order-" + o.id,
        group: "Orders",
        title: o.order_number,
        detail: `${o.customer.display_name} · ${o.route.pickup_label} → ${o.route.drop_label} · ${label(o.status)}`,
        go: open("order", o, "orders"),
      })),
      ...driverItems.map((d) => ({
        key: "driver-" + d.id,
        group: "Drivers",
        title: [d.first_name, d.last_name].filter(Boolean).join(" "),
        detail: `${d.driver_number} · ${d.phone_masked} · ${label(d.account_status)}`,
        go: open("driver", d, "partners"),
      })),
      ...customerItems.map((c) => ({
        key: "customer-" + c.id,
        group: "Customers",
        title: c.display_name,
        detail: `${c.customer_number} · ${c.phone_masked}${c.customer_type === "BUSINESS" ? " · Business" : ""}`,
        go: open("customer", c, "customers"),
      })),
    ];
  }, [
    ordersRes.data,
    exactOrderRes.data,
    driversRes.data,
    customersRes.data,
    ready,
    text,
    loaded,
    canAny,
    router,
    onClose,
  ]);

  const active = Math.min(index, Math.max(0, results.length - 1));
  const loadingAny =
    (canOrders && ordersRes.loading) ||
    (looksLikeOrderNumber && canOrders && exactOrderRes.loading) ||
    (canDrivers && driversRes.loading) ||
    (canCustomers && customersRes.loading);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((active + 1) % Math.max(1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((active - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      results[active].go();
    }
  };

  const status = !text.trim()
    ? "Type an order number (e.g. ORD-…), name, phone digits or screen."
    : text.trim().length < 2
      ? "Type at least 2 characters."
      : loadingAny || q !== text.trim()
        ? "Searching…"
        : results.length === 0
          ? `Nothing found for "${text.trim()}".`
          : null;

  return (
    <div className="search-scrim" onMouseDown={onClose}>
      <div
        className="search-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="search-input">
          <Search size={17} aria-hidden="true" />
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setIndex(0);
            }}
            placeholder="Search orders, drivers, customers and screens"
            aria-label="Search"
            aria-controls="search-results"
            aria-activedescendant={
              results[active] ? "search-" + results[active].key : undefined
            }
          />
          <button
            type="button"
            className="search-close"
            onClick={onClose}
            aria-label="Close search"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div id="search-results" className="search-results" role="listbox">
          {results.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || results[i - 1].group !== r.group) && (
                <p className="search-group">{r.group}</p>
              )}
              <button
                type="button"
                id={"search-" + r.key}
                role="option"
                aria-selected={i === active}
                className={"search-result" + (i === active ? " active" : "")}
                onMouseEnter={() => setIndex(i)}
                onClick={r.go}
              >
                <strong>{r.title}</strong>
                <small>{r.detail}</small>
              </button>
            </div>
          ))}
          {status && <p className="search-status">{status}</p>}
        </div>
        <p className="search-foot">
          <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open ·{" "}
          <kbd>Esc</kbd> to close
        </p>
      </div>
    </div>
  );
}
