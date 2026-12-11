"use client";

import { useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { labels, type Lang } from "@/lib/i18n";
import OrderScanner from "@/components/OrderScanner";

type Props = { lang: Lang; setLang: (lang: Lang) => void; pathname: string; t: (typeof labels)["pl"] };
const subscribe = () => () => {};

function NavIcon({ index }: { index: number }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {index === 0 ? <><path d="m3 9 9-6 9 6v11H3zM8 20v-7h8v7" /><path d="M7 9h10" /></> :
      index === 1 ? <><path d="m12 3 2 3 3-.2.5 3.2 3 1-.8 3.1 1 2.8-3 1.5-.8 3.1-3.1-.3-2.3 2-2.3-2-3.1.3-.8-3.1-3-1.5 1-2.8-.8-3.1 3-1L7 5.8l3 .2z" /><circle cx="12" cy="12" r="3" /></> :
      index === 2 ? <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 3h6v4H9zM9 12h6M9 16h4" /></> :
      <><path d="M2 7h12v11H2zM14 11h4l4 4v3h-8" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="19" r="2" /></>}
  </svg>;
}

export default function MobileNav({ lang, setLang, pathname, t }: Props) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const settings = useRef<HTMLDialogElement>(null);
  const items = [{ href: "/", label: t.inventoryTab }, { href: "/parts", label: t.partsTab },
    { href: "/shipments", label: t.shipmentsTab }, { href: "/sent", label: t.sentTab }];
  if (!mounted) return null;
  const language = <div className="workspace-languages" aria-label={t.languageToggle}>
    {(["pl", "de"] as const).map(value => <button key={value} type="button" className={lang === value ? "active" : ""}
      onClick={() => setLang(value)} aria-pressed={lang === value}>{value.toUpperCase()}</button>)}
  </div>;
  return createPortal(<>
    <aside className="workspace-sidebar">
      <Link href="/" className="workspace-brand"><span className="workspace-brand-mark">FL</span><span>Flächenschnee<span>schieber</span></span></Link>
      <div className="workspace-caption">{lang === "pl" ? "PANEL PRACOWNIKA" : "MITARBEITERBEREICH"}</div>
      <nav aria-label={lang === "pl" ? "Menu główne" : "Hauptmenü"}>
        {items.map((item, index) => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}
          className={`workspace-side-link ${pathname === item.href ? "active" : ""}`}><NavIcon index={index} />{item.label}</Link>)}
      </nav>
      <div className="workspace-sidebar-bottom"><Link href="/admin">{t.adminButton}</Link><Link href="/activity">{lang === "pl" ? "Historia operacji" : "Aktivitätsverlauf"}</Link>{language}</div>
    </aside>
    <nav className="workspace-bottom-nav" aria-label={lang === "pl" ? "Menu główne" : "Hauptmenü"}>
      {items.map((item, index) => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}
        className={pathname === item.href ? "active" : ""}><NavIcon index={index} /><span>{item.label}</span></Link>)}
    </nav>
    <button className="workspace-settings" type="button" onClick={() => settings.current?.showModal()}
      aria-label={lang === "pl" ? "Ustawienia i język" : "Einstellungen und Sprache"}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" /></svg>
    </button>
    <dialog className="workspace-settings-dialog" ref={settings}>
      <div className="workspace-settings-title"><h2>{lang === "pl" ? "Ustawienia" : "Einstellungen"}</h2><button type="button" onClick={() => settings.current?.close()} aria-label={lang === "pl" ? "Zamknij" : "Schließen"}>×</button></div>
      <p>{t.languageToggle}</p>{language}
      <Link href="/admin" onClick={() => settings.current?.close()}>{t.adminButton}</Link>
      <Link href="/activity" onClick={() => settings.current?.close()}>{lang === "pl" ? "Historia operacji" : "Aktivitätsverlauf"}</Link>
    </dialog>
    <OrderScanner lang={lang} />
  </>, document.body);
}
