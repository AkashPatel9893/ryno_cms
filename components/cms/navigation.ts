import {
  BarChart3,
  Building2,
  Database,
  Gift,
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

/** The screens the workspace can show. Each nav item opens one of them. */
export type Section =
  | "Dashboard"
  | "Live map"
  | "Orders"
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
  | "Settings"
  | "Data";

export type NavItem = {
  section: Section;
  label: string;
  /** URL path segment; "" is the workspace home. */
  slug: string;
  icon: LucideIcon;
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
      },
      {
        section: "Live map",
        label: "Live map",
        slug: "live-map",
        icon: Map,
      },
      {
        section: "Orders",
        label: "Orders",
        slug: "orders",
        icon: Package,
      },
      {
        section: "Safety",
        label: "Safety",
        slug: "safety",
        icon: ShieldAlert,
      },
      {
        section: "Support",
        label: "Support",
        slug: "support",
        icon: Headset,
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
      },
      {
        section: "Zones",
        label: "Zones & vehicles",
        slug: "zones",
        icon: MapPinned,
      },
      {
        section: "Incentives",
        label: "Rider incentives",
        slug: "incentives",
        icon: Gift,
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
      },
      {
        section: "Payments",
        label: "Payments & reports",
        slug: "payments",
        icon: WalletCards,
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
      },
      {
        section: "Marketing",
        label: "Marketing",
        slug: "marketing",
        icon: Megaphone,
      },
      {
        section: "Analytics",
        label: "Analytics",
        slug: "analytics",
        icon: BarChart3,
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
      },
      {
        section: "Settings",
        label: "Business rules",
        slug: "settings",
        icon: Settings,
      },
      {
        section: "Data",
        label: "Data import/export",
        slug: "data",
        icon: Database,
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

export const descriptions: Record<Section, string> = {
  Dashboard: "Your last-mile operations at a glance.",
  "Live map": "Every online driver and active trip, with manual dispatch.",
  Orders: "Track each booking, its backend status and how the customer pays.",
  Safety: "Driver behaviour reports and damage or loss claims.",
  Support:
    "Resolve customer and driver tickets, triage issues, and send updates.",
  Partners:
    "Driver applications, KYC documents and the people keeping Bengaluru moving.",
  Zones: "Where Ryno operates, and which vehicles customers can book.",
  Pricing: "Fare cards per vehicle type, with a live fare preview.",
  Payments:
    "Money collected, the finance statement, and the history of any record.",
  Customers: "Individual customers, business accounts and website enquiries.",
  Marketing: "Coupons, campaigns and the images they use.",
  Analytics:
    "Explore booking demand, delivered fares and real-time operations.",
  Incentives:
    "Programmes that pay riders for reaching targets, and perks shown in the app.",
  Settings: "Limits and rules the platform runs on, per market or for all.",
  Staff: "Who can sign in to the console, and what each role can do.",
  Data: "Bring validated records in. Download traceable CSV snapshots.",
};
