import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SprintPilot AI",
  description: "Project planning and delivery for software teams",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
