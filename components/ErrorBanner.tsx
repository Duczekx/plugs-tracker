"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { Lang } from "@/lib/i18n";
import styles from "./ErrorBanner.module.css";

type Props = { message?: string | null; onClose?: () => void; lang?: Lang };
const subscribe = () => () => {};

function VisibleErrorBanner({ message, onClose, lang = "pl" }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const close = () => { setDismissed(true); onClose?.(); };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !dismissed) {
        // Close the error first, leaving any form/dialog underneath open.
        event.preventDefault();
        event.stopImmediatePropagation();
        setDismissed(true);
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [dismissed, onClose]);

  if (dismissed) return null;
  return createPortal(
    <section className={styles.banner} role="alert" aria-atomic="true" lang={lang}>
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10.3 4.5a2 2 0 0 1 3.4 0l7.5 13A2 2 0 0 1 19.5 20h-15a2 2 0 0 1-1.7-2.5z" />
          <path d="M12 9v4" strokeLinecap="round" /><circle cx="12" cy="16.5" r=".8" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <div className={styles.content}>
        <h2 className={styles.title}>{lang === "de" ? "Ein Fehler ist aufgetreten" : "Wystąpił błąd"}</h2>
        <p className={styles.message}>{message}</p>
      </div>
      <button type="button" className={styles.close} onClick={close}
        aria-label={lang === "de" ? "Fehlermeldung schließen" : "Zamknij komunikat błędu"}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </section>, document.body
  );
}

export default function ErrorBanner(props: Props) {
  // Portals are client-only. The server and initial hydration both render nothing.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  if (!mounted || !props.message) return null;
  return <VisibleErrorBanner key={props.message} {...props} />;
}
