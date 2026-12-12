"use client";
import Link from "next/link";
import Image from "next/image";
import { navGroups, type Section } from "@/components/cms/navigation";
import { useNavCounts } from "@/components/cms/nav-counts";
import { useWorkspace } from "@/lib/cms/client";

/** Grouped navigation: Operate, Supply, Money, Grow, Admin — filtered by RBAC permissions. */
export function Sidebar({
  mobile,
  setMobile,
  section,
}: {
  mobile: boolean;
  setMobile: (value: boolean) => void;
  section: Section;
}) {
  const { loaded, canAny } = useWorkspace();
  const counts = useNavCounts();

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: loaded
        ? group.items.filter((item) => canAny(...item.requiredPerms))
        : group.items,
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside className={"sidebar " + (mobile ? "open" : "")}>
      <Link href="/" className="brand" aria-label="Ryno mobility home">
        <Image
          src="/ryno-logo.png"
          width={112}
          height={51}
          alt="Ryno mobility"
          priority
        />
      </Link>
      <nav aria-label="Main navigation">
        {visibleGroups.map((group) => (
          <div key={group.title} className="nav-group">
            <span className="nav-group-title">{group.title}</span>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = section === item.section;
              const badge = counts[item.section];
              return (
                <Link
                  href={"/" + item.slug}
                  key={item.slug}
                  className={active ? "active" : ""}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobile(false)}
                >
                  <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                  <span className="nav-label">{item.label}</span>
                  {badge && (
                    <span
                      className={"nav-count" + (badge.urgent ? " urgent" : "")}
                      title={badge.title}
                      aria-label={badge.title}
                    >
                      {badge.count > 99 ? "99+" : badge.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
