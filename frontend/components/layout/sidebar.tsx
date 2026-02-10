"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserCog,
  Calendar,
  CalendarOff,
  FileText,
  FlaskConical,
  Settings,
  Phone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const menuItems = [
  { href: "/dashboard", label: "대시보드", icon: LayoutDashboard },
  { href: "/dashboard/teams", label: "팀 관리", icon: Users },
  { href: "/dashboard/engineers", label: "엔지니어", icon: UserCog },
  { href: "/dashboard/schedules", label: "스케줄", icon: Calendar },
  { href: "/dashboard/leaves", label: "휴가 관리", icon: CalendarOff },
  { href: "/dashboard/call-logs", label: "콜 로그", icon: FileText },
  { href: "/dashboard/test-call", label: "테스트 콜", icon: FlaskConical },
  { href: "/dashboard/settings", label: "설정", icon: Settings },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1 px-3 py-2">
      {menuItems.map((item) => {
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:bg-card h-screen sticky top-0">
      <div className="flex items-center gap-2 border-b px-5 py-4">
        <Phone className="h-5 w-5 text-primary" />
        <span className="text-lg font-bold">AWS OnCall</span>
      </div>
      <NavLinks />
    </aside>
  );
}

export function MobileSidebar({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-60 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2 text-left">
            <Phone className="h-5 w-5 text-primary" />
            <span>AWS OnCall</span>
          </SheetTitle>
        </SheetHeader>
        <NavLinks onNavigate={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
