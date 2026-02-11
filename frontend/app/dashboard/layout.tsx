"use client";

import { usePathname, useRouter } from "next/navigation";
import TopNavigation from "@cloudscape-design/components/top-navigation";
import AppLayoutToolbar from "@cloudscape-design/components/app-layout-toolbar";
import SideNavigation, {
  type SideNavigationProps,
} from "@cloudscape-design/components/side-navigation";
import { FlashProvider, FlashNotifications } from "@/components/cloudscape/flash-context";

const NAV_ITEMS: SideNavigationProps.Item[] = [
  { type: "link", text: "대시보드", href: "/dashboard" },
  { type: "link", text: "팀 관리", href: "/dashboard/teams" },
  { type: "link", text: "엔지니어", href: "/dashboard/engineers" },
  { type: "link", text: "스케줄", href: "/dashboard/schedules" },
  { type: "link", text: "휴가 관리", href: "/dashboard/leaves" },
  { type: "link", text: "콜 로그", href: "/dashboard/call-logs" },
  { type: "link", text: "테스트 콜", href: "/dashboard/test-call" },
  { type: "link", text: "설정", href: "/dashboard/settings" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  let activeHref = "/dashboard";
  for (const item of NAV_ITEMS) {
    if (item.type !== "link" || !item.href) continue;
    const href = item.href;
    if (href === "/dashboard") {
      if (pathname === "/dashboard") activeHref = href;
    } else if (pathname.startsWith(href) && href.length > activeHref.length) {
      activeHref = href;
    }
  }

  return (
    <FlashProvider>
      <div id="h" style={{ position: "sticky", top: 0, zIndex: 1002 }}>
        <TopNavigation
          identity={{
            href: "/dashboard",
            title: "AWS OnCall",
            onFollow: (event) => {
              event.preventDefault();
              router.push("/dashboard");
            },
          }}
          utilities={[
            {
              type: "menu-dropdown",
              iconName: "settings",
              ariaLabel: "설정",
              title: "설정",
              items: [
                { id: "settings", text: "시스템 설정" },
                { id: "test-call", text: "테스트 콜" },
              ],
              onItemFollow: (event) => {
                event.preventDefault();
                const id = event.detail.id;
                if (id === "settings") router.push("/dashboard/settings");
                else if (id === "test-call") router.push("/dashboard/test-call");
              },
            },
          ]}
          i18nStrings={{
            overflowMenuTriggerText: "더보기",
            overflowMenuTitleText: "메뉴",
          }}
        />
      </div>
      <AppLayoutToolbar
        navigation={
          <SideNavigation
            activeHref={activeHref}
            items={NAV_ITEMS}
            onFollow={(event) => {
              event.preventDefault();
              router.push(event.detail.href);
            }}
          />
        }
        notifications={<FlashNotifications />}
        stickyNotifications
        content={children}
        toolsHide
        headerSelector="#h"
      />
    </FlashProvider>
  );
}
