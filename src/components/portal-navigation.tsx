"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Boxes, CircleHelp, CreditCard, FileUp, GraduationCap, LayoutDashboard, Search, Settings, Users, Wallet } from "lucide-react";
import type { AdminProfile } from "@/lib/auth";

const items = [
  { href: "/dashboard", label: "الرئيسية", icon: LayoutDashboard, group: "نظرة عامة" },
  { href: "/taxonomy", label: "التصنيفات الدراسية", icon: GraduationCap },
  { href: "/books", label: "الكتب والمناهج", icon: BookOpen },
  { href: "/curriculum-import", label: "استيراد Markdown", icon: FileUp },
  { href: "/nodes", label: "شجرة المحتوى", icon: Boxes },
  { href: "/question-bank", label: "بنك الأسئلة", icon: CircleHelp },
  { href: "/users", label: "المستخدمون", icon: Users, group: "إدارة المنصة", admin: true },
  { href: "/plans", label: "باقات الاشتراك", icon: Wallet, admin: true },
  { href: "/invoices", label: "الفواتير والمدفوعات", icon: CreditCard, admin: true },
  { href: "/settings", label: "إعدادات المنصة", icon: Settings, group: "الإعدادات", superAdmin: true },
  { href: "/search-test", label: "اختبار البحث الدلالي", icon: Search, group: "أدوات" },
];

export function PortalNavigation({ profile }: { profile: AdminProfile }) {
  const pathname = usePathname();
  return <nav className="nav-list" aria-label="القائمة الرئيسية">
    {items.filter((item) =>
      (!item.admin || profile.role === "admin" || profile.role === "super_admin")
      && (!item.superAdmin || profile.role === "super_admin")
    ).map((item) => {
      const Icon = item.icon;
      const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
      return <div key={item.href}>
        {item.group && <div className="nav-caption">{item.group}</div>}
        <Link href={item.href} className={`nav-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
          <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>
        </Link>
      </div>;
    })}
  </nav>;
}
