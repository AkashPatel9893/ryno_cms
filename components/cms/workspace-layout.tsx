"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Workspace from "@/components/cms/workspace";
import { navItemForSlug } from "@/components/cms/navigation";

export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const verificationPage = /^\/partners\/drivers\/[^/]+\/verification\/?$/.test(
    pathname,
  );
  const item = navItemForSlug(
    verificationPage ? "partners" : pathname.replace(/^\/|\/$/g, ""),
  );
  if (!item) return children;
  return (
    <>
      <Workspace
        section={item.section}
        verificationDriverId={
          verificationPage ? pathname.split("/")[3] : undefined
        }
      />
      {children}
    </>
  );
}
