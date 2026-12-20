import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "بوابة مساعد دراستي",
  description: "منصة إدارة المناهج والمستخدمين والاشتراكات لتطبيق مساعد دراستي.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
