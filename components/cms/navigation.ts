import {
  BarChart3,
  BellRing,
  Building2,
  Database,
  Gift,
  History,
  Settings,
  Headset,
  LayoutDashboard,
  Map,
  MapPinned,
  Megaphone,
  Package,
  ShieldAlert,
  Tags,
  UserCog,
  UsersRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import type { PermCode } from "@/lib/cms/types";

/** The screens the workspace can show. Each nav item opens one of them. */
export type Section =
  | "Dashboard"
  | "Live map"
  | "Orders"
  | "Alerts"
  | "Safety"
  | "Support"
  | "Partners"
  | "Zones"
  | "Pricing"
  | "Payments"
  | "Customers"
  | "Marketing"
  | "Analytics"
  | "Incentives"
  | "Staff"
  | "Audit"
  | "Settings"
  | "Data";

export type NavItem = {
  section: Section;
  label: string;
  /** URL path segment; "" is the workspace home. */
  slug: string;
  icon: LucideIcon;
  /** Any one of these permissions grants access to the screen. Empty = any signed-in admin. */
  requiredPerms: PermCode[];
  /** Whether the top reporting period picker affects this screen. */
  usesPeriod?: boolean;
};

export const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Operate",
    items: [
      {
        section: "Dashboard",
        label: "Dashboard",
        slug: "",
        icon: LayoutDashboard,
        requiredPerms: ["analytics.read"],
        usesPeriod: true,
      },
      {
        section: "Live map",
        label: "Live map",
        slug: "live-map",
        icon: Map,
        requiredPerms: ["dispatch.manage", "orders.manage"],
        usesPeriod: false,
      },
      {
        section: "Orders",
        label: "Orders",
        slug: "orders",
        icon: Package,
        requiredPerms: ["orders.manage", "payments.refund"],
        usesPeriod: true,
      },
      {
        section: "Alerts",
        label: "Ops alerts",
        slug: "alerts",
        icon: BellRing,
        requiredPerms: ["alerts.manage"],
        usesPeriod: false,
      },
      {
        section: "Safety",
        label: "Safety",
        slug: "safety",
        icon: ShieldAlert,
        requiredPerms: ["safety.manage"],
        usesPeriod: false,
      },
      {
        section: "Support",
        label: "Support",
        slug: "support",
        icon: Headset,
        requiredPerms: ["support.manage"],
        usesPeriod: false,
      },
    ],
  },
  {
    title: "Supply",
    items: [
      {
        section: "Partners",
        label: "Drivers & KYC",
        slug: "partners",
        icon: UsersRound,
        requiredPerms: ["drivers.manage", "kyc.review", "partners.manage"],
        usesPeriod: true,
      },
      {
        section: "Zones",
        label: "Zones & vehicles",
        slug: "zones",
        icon: MapPinned,
        requiredPerms: ["pricing.manage", "workspace.read"],
        usesPeriod: false,
      },
      {
        section: "Incentives",
        label: "Rider incentives",
        slug: "incentives",
        icon: Gift,
        requiredPerms: ["marketing.manage"],
        usesPeriod: false,
      },
    ],
  },
  {
    title: "Money",
    items: [
      {
        section: "Pricing",
        label: "Pricing",
        slug: "pricing",
        icon: Tags,
        requiredPerms: ["pricing.manage"],
        usesPeriod: false,
      },
      {
        section: "Payments",
        label: "Payments & reports",
        slug: "payments",
        icon: WalletCards,
        requiredPerms: [
          "payments.read",
          "reports.read",
          "payouts.manage",
          "audit.read",
        ],
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Grow",
    items: [
      {
        section: "Customers",
        label: "Customers B2C / B2B",
        slug: "customers",
        icon: Building2,
        requiredPerms: [
          "customers.manage",
          "customers.review",
          "partners.manage",
          "support.manage",
        ],
        usesPeriod: true,
      },
      {
        section: "Marketing",
        label: "Marketing",
        slug: "marketing",
        icon: Megaphone,
        requiredPerms: ["marketing.manage", "pricing.manage"],
        usesPeriod: true,
      },
      {
        section: "Analytics",
        label: "Analytics",
        slug: "analytics",
        icon: BarChart3,
        requiredPerms: ["analytics.read"],
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Admin",
    items: [
      {
        section: "Staff",
        label: "Staff",
        slug: "staff",
        icon: UserCog,
        requiredPerms: ["workspace.read"],
        usesPeriod: false,
      },
      {
        section: "Audit",
        label: "Audit log",
        slug: "audit",
        icon: History,
        requiredPerms: ["audit.read"],
        usesPeriod: true,
      },
      {
        section: "Settings",
        label: "Business rules",
        slug: "settings",
        icon: Settings,
        requiredPerms: [
          "payouts.manage",
          "marketing.manage",
          "payments.manage",
          "app_versions.manage",
        ],
        usesPeriod: false,
      },
      {
        section: "Data",
        label: "Data import/export",
        slug: "data",
        icon: Database,
        requiredPerms: ["data.import", "data.export"],
        usesPeriod: true,
      },
    ],
  },
];

export const navItems: NavItem[] = navGroups.flatMap((group) => group.items);

/** The nav item for a URL path segment ("" or "dashboard" is the dashboard). */
export function navItemForSlug(slug: string): NavItem | undefined {
  // Old links: /dashboard is home, /reports now lives in Payments & reports.
  const normalized =
    slug === "dashboard" ? "" : slug === "reports" ? "payments" : slug;
  return navItems.find((item) => item.slug === normalized);
}

/** First accessible route slug for users whose role cannot open `/` (Dashboard). */
export function firstAllowedSlug(
  canAny: (...perms: PermCode[]) => boolean,
): string {
  const allowed = navItems.find((item) => canAny(...item.requiredPerms));
  return allowed ? "/" + allowed.slug : "/staff";
}

export const descriptions: Record<Section, string> = {
  Dashboard: "Your last-mile operations at a glance.",
  "Live map": "Every online driver and active trip, with manual dispatch.",
  Orders: "Track each booking, its backend status and how the customer pays.",
  Alerts:
    "Operational alerts requiring acknowledgement, investigation or resolution.",
  Safety: "Driver behaviour reports, live SOS incidents and goods claims.",
  Support:
    "Resolve customer and driver tickets, triage live chats, and send updates.",
  Partners:
    "Driver applications, Easebuzz KYC verification and active fleet partners.",
  Zones: "Where Ryno operates, and which vehicles customers can book.",
  Pricing: "Fare cards per vehicle type & zone, surge rules and booking notes.",
  Payments:
    "Money collected, finance statements, payouts, reconciliation and audit trails.",
  Customers:
    "Individual customers, booking blocks, business accounts and website enquiries.",
  Marketing:
    "Coupons, home banners, creative assets, referrals and app content.",
  Analytics:
    "Explore booking demand, delivered fares and real-time operations.",
  Incentives:
    "Programmes that pay riders for reaching targets, and perks shown in the app.",
  Settings:
    "Platform business rules per market, checkout payment controls and app version rules.",
  Staff: "Who can sign in to the console, and what each role can do.",
  Audit:
    "Global admin action feed with structured before/after state diff inspection.",
  Data: "Bring validated records in. Download traceable CSV snapshots.",
};
