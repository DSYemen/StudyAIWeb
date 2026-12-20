import { PortalShell, PageContainer } from "@/components/portal-shell";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireStaff();
  return <PortalShell profile={profile}><PageContainer>{children}</PageContainer></PortalShell>;
}
