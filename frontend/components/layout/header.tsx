"use client";

import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";

const pageTitles: Record<string, string> = {
  "/dashboard": "대시보드",
  "/dashboard/teams": "팀 관리",
  "/dashboard/engineers": "엔지니어 관리",
  "/dashboard/schedules": "스케줄 관리",
  "/dashboard/leaves": "휴가 관리",
  "/dashboard/call-logs": "콜 로그",
  "/dashboard/test-call": "테스트 콜",
  "/dashboard/settings": "설정",
};

export function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const pathname = usePathname();
  const title = pageTitles[pathname] || "AWS OnCall";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-4 md:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={onMenuClick}
      >
        <Menu className="h-5 w-5" />
        <span className="sr-only">메뉴 열기</span>
      </Button>
      <h1 className="text-lg font-semibold">{title}</h1>
    </header>
  );
}
