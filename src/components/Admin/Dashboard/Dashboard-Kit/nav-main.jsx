"use client";

import { ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import Link from "next/link";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";

export function NavMain({ items, user }) {
  const pathname = usePathname();
  const role = user?.role;

  const visibleItems = items.filter(
    (item) => !item.superAdminOnly || role === "SUPER_ADMIN"
  );

  /**
   * `/dashboard` must only light up on an exact match, or it would stay
   * active on every child route.
   */
  const isCurrent = (url) =>
    url === "/dashboard" ? pathname === url : pathname.startsWith(url);

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Store Management</SidebarGroupLabel>
      <SidebarMenu>
        {visibleItems.map((item) => {
          const hasChildren = item.items?.length > 0;
          const active = hasChildren
            ? item.items.some((child) => isCurrent(child.url))
            : isCurrent(item.url);

          if (hasChildren) {
            return (
              <Collapsible
                key={item.title}
                asChild
                defaultOpen={active}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    {/* Active/hover styling comes from the sidebar tokens so it
                        tracks the theme; it used to be hardcoded blue-600 and
                        gray-100. */}
                    <SidebarMenuButton tooltip={item.title} isActive={active}>
                      {item.icon && <item.icon />}
                      <span>{item.title}</span>
                      <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {item.items.map((child) => (
                        <SidebarMenuSubItem key={child.title}>
                          <SidebarMenuSubButton
                            asChild
                            isActive={pathname === child.url}
                          >
                            <Link href={child.url}>
                              <span>{child.title}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            );
          }

          return (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton asChild tooltip={item.title} isActive={active}>
                <Link href={item.url}>
                  {item.icon && <item.icon />}
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
