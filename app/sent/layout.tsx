import { Suspense } from "react";
export default function SentLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="app-shell"><p role="status">…</p></div>}>{children}</Suspense>;
}
