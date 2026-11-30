import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Haal",
  description: "Tell your doctor everything, in your own language.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="hi"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
