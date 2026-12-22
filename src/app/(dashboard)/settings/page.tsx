import { redirect } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { GeminiSettings } from "@/components/gemini-settings";
import { requireStaff } from "@/lib/auth";

export default async function SettingsPage() {
  const { profile } = await requireStaff();
  if (profile.role !== "super_admin") redirect("/dashboard");
  return <>
    <PageHeading
      eyebrow="إعدادات المنصة"
      title="إعدادات الذكاء الاصطناعي"
      description="إدارة مفتاح Gemini المركزي ومراقبة الاستخدام التشغيلي."
    />
    <GeminiSettings />
  </>;
}
