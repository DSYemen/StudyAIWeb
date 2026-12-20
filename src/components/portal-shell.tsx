import Link from "next/link";
import { GraduationCap, LogOut, Settings2 } from "lucide-react";
import { signOut } from "@/app/actions";
import type { AdminProfile } from "@/lib/auth";
import { PortalNavigation } from "@/components/portal-navigation";
import { ThemeToggle } from "@/components/theme-toggle";

export function PortalShell({
  profile,
  children,
}: {
  profile: AdminProfile;
  children: React.ReactNode;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand">
          <span className="brand-mark"><GraduationCap size={23} /></span>
          <span>
            <span className="brand-title" style={{ display: "block" }}>مساعد دراستي</span>
            <span className="brand-subtitle">بوابة الإدارة</span>
          </span>
        </Link>
        <PortalNavigation profile={profile} />
        <div className="sidebar-bottom">
          <div className="profile-mini">
            <span className="avatar">{profile.full_name.trim().charAt(0) || "م"}</span>
            <span style={{ minWidth: 0 }}>
              <span className="row-title" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {profile.full_name}
              </span>
              <span className="row-meta">{profile.role === "editor" ? "محرر المناهج" : "مسؤول النظام"}</span>
            </span>
          </div>
          <form action={signOut}>
            <button type="submit" className="nav-link" style={{ width: "100%", border: 0, background: "transparent", cursor: "pointer" }}>
              <LogOut size={16} /><span>تسجيل الخروج</span>
            </button>
          </form>
        </div>
      </aside>
      <div className="main-content">
        <header className="topbar">
          <div className="topbar-title">بوابة إدارة مساعد دراستي</div>
          <div className="topbar-actions"><Settings2 size={16} /><span>مساحة العمل</span><span className="pill">متصل</span><ThemeToggle /></div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function PageContainer({ children }: { children: React.ReactNode }) {
  return <main className="page-content">{children}</main>;
}
