"use client";
import Link from "next/link";
import Image from "next/image";
import { navGroups, type Section } from "@/components/cms/navigation";

/** Grouped navigation: Operate, Supply, Money, Grow, Admin. */
export function Sidebar({
  mobile,
  setMobile,
  section,
}: {
  mobile: boolean;
  setMobile: (value: boolean) => void;
  section: Section;
}) {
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
        <span className="brand-tag">ops console</span>
      </Link>
      <nav aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.title} className="nav-group">
            <span className="nav-group-title">{group.title}</span>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = section === item.section;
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
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
