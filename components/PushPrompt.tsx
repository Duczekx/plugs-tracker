"use client";

import ErrorBanner from "@/components/ErrorBanner";

import { useEffect, useMemo, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { labels } from "@/lib/i18n";

type NotificationTypes = {
  lowStock: boolean;
  ready: boolean;
  importErrors: boolean;
  stockChange: boolean;
};

const defaultTypes: NotificationTypes = {
  lowStock: true,
  ready: true,
  importErrors: true,
  stockChange: true,
};

const isIOS = () =>
  typeof navigator !== "undefined" &&
  /iphone|ipad|ipod/i.test(navigator.userAgent);

const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true);

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

export default function PushPrompt({ lang }: { lang?: Lang }) {
  const [activeLang, setActiveLang] = useState<Lang>(lang ?? "pl");
  const [isOpen, setIsOpen] = useState(false);
  const [isDenied, setIsDenied] = useState(false);
  const [types, setTypes] = useState<NotificationTypes>(defaultTypes);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscriptionStatus, setSubscriptionStatus] = useState<"unknown" | "none" | "active">(
    "unknown"
  );
  const t = labels[activeLang];

  const supportsPush = useMemo(() => {
    if (typeof window === "undefined") {
      return false;
    }
    const isMobile = window.matchMedia("(max-width: 900px)").matches;
    return (
      isMobile &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window
    );
  }, []);
  const showForIOS = useMemo(() => {
    if (typeof window === "undefined") {
      return false;
    }
    const isMobile = window.matchMedia("(max-width: 900px)").matches;
    return isMobile && isIOS() && !isStandalone();
  }, []);

  useEffect(() => {
    if (!lang && typeof window !== "undefined") {
      const stored = window.localStorage.getItem("plugs-tracker-lang");
      if (stored === "pl" || stored === "de") {
        setActiveLang(stored);
      }
    }
  }, [lang]);

  useEffect(() => {
    if (!supportsPush && !showForIOS) {
      return;
    }
    if (supportsPush) {
      setPermission(Notification.permission);
    }
    const load = async () => {
      if (supportsPush) {
        if (Notification.permission === "granted") {
          return;
        }
        if (Notification.permission === "denied") {
          setIsDenied(true);
        }
        if (Notification.permission !== "denied") {
          try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
              return;
            }
          } catch {
            // ignore
          }
        }
      }
      const response = await fetch("/api/push/preferences", { cache: "no-store" });
      if (!response.ok) {
        return;
      }
      const data = await response.json();
      const askAfter = data.askAfter ? new Date(data.askAfter) : null;
      const now = new Date();
      if (data.optIn === "ENABLED" || data.optIn === "DENIED") {
        return;
      }
      if (data.optIn === "LATER" && askAfter && askAfter > now) {
        return;
      }
      if (data.notificationTypes) {
        setTypes({ ...defaultTypes, ...data.notificationTypes });
      }
      setIsOpen(true);
    };
    load().catch(() => null);
  }, [supportsPush, showForIOS]);

  useEffect(() => {
    if (!supportsPush) {
      return;
    }
    const loadSubscription = async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setSubscriptionStatus(sub ? "active" : "none");
      } catch {
        setSubscriptionStatus("unknown");
      }
    };
    loadSubscription().catch(() => null);
  }, [supportsPush, permission]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const updateType = (key: keyof NotificationTypes) =>
    setTypes((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleLater = async () => {
    setIsSubmitting(true);
    await fetch("/api/push/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "later", askAfterDays: 7, locale: activeLang }),
    }).catch(() => null);
    setIsSubmitting(false);
    setIsOpen(false);
  };

  const handleDeny = async () => {
    setIsSubmitting(true);
    await fetch("/api/push/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "deny", locale: activeLang }),
    }).catch(() => null);
    setIsSubmitting(false);
    setIsOpen(false);
  };

  const handleEnable = async () => {
    setError(null);
    if (!supportsPush) {
      setError(t.pushPromptUnsupported);
      return;
    }
    setIsSubmitting(true);
    const permission = await Notification.requestPermission();
    setPermission(permission);
    if (permission !== "granted") {
      await fetch("/api/push/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deny", locale: activeLang }),
      }).catch(() => null);
      setIsSubmitting(false);
      setIsOpen(false);
      return;
    }
    const reg = await navigator.serviceWorker.register("/sw.js");
    const publicKeyRes = await fetch("/api/push/public-key", { cache: "no-store" });
    if (!publicKeyRes.ok) {
      setError(t.pushPromptError);
      setIsSubmitting(false);
      return;
    }
    const keyResponse = await publicKeyRes.json();
    const key = keyResponse.publicKey ?? keyResponse.key ?? "";
    if (!key) {
      setError(t.pushPromptError);
      setIsSubmitting(false);
      return;
    }
    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription,
        notificationTypes: types,
        userAgent: navigator.userAgent,
        locale: activeLang,
      }),
    });
    if (!response.ok) {
      setError(t.pushPromptError);
      setIsSubmitting(false);
      return;
    }
    setIsSubmitting(false);
    setIsOpen(false);
    setSubscriptionStatus("active");
  };

  const handleSubscribeOnly = async () => {
    if (!supportsPush) {
      setError(t.pushPromptUnsupported);
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      const publicKeyRes = await fetch("/api/push/public-key", { cache: "no-store" });
      if (!publicKeyRes.ok) {
        setError(t.pushPromptError);
        return;
      }
      const keyResponse = await publicKeyRes.json();
      const key = keyResponse.publicKey ?? keyResponse.key ?? "";
      if (!key) {
        setError(t.pushPromptError);
        return;
      }
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription,
          notificationTypes: types,
          userAgent: navigator.userAgent,
          locale: activeLang,
        }),
      });
      if (!response.ok) {
        setError(t.pushPromptError);
        return;
      }
      setSubscriptionStatus("active");
    } catch {
      setError(t.pushPromptError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (!supportsPush) {
      return;
    }
    setIsSubmitting(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const response = await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub?.endpoint,
          locale: activeLang,
        }),
      });
      if (response.ok) {
        await sub?.unsubscribe();
      }
      setSubscriptionStatus("none");
    } catch {
      setError(t.pushPromptError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const manualLabels = {
    subscribe: activeLang === "pl" ? "Aktywuj subskrypcje" : "Abo aktivieren",
    unsubscribe: activeLang === "pl" ? "Wylacz" : "Deaktivieren",
  };

  const renderManualPanel = () => (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-header">
        <div>
          <h3 className="title">{t.pushPromptTitle}</h3>
          <p className="subtitle">{t.pushPromptDescription}</p>
        </div>
      </div>
      {permission === "denied" && (
        <div className="alert">
          {t.pushPromptDeniedHint}{" "}
          {isIOS()
            ? "Ustawienia -> Powiadomienia -> Safari -> Witryny -> zezwol."
            : ""}
        </div>
      )}
      {permission === "granted" && (
        <div className="alert">{t.pushPromptEnabled ?? "Wlaczone"}</div>
      )}
      <ErrorBanner message={error} onClose={() => setError(null)} lang={activeLang} />
      <div className="form-actions">
        {permission === "default" && (
          <button
            type="button"
            className="button"
            onClick={handleEnable}
            disabled={isSubmitting}
          >
            {t.pushPromptEnable}
          </button>
        )}
        {permission === "granted" && subscriptionStatus !== "active" && (
          <button
            type="button"
            className="button"
            onClick={handleSubscribeOnly}
            disabled={isSubmitting}
          >
            {manualLabels.subscribe}
          </button>
        )}
        {permission === "granted" && subscriptionStatus === "active" && (
          <button
            type="button"
            className="button button-ghost"
            onClick={handleUnsubscribe}
            disabled={isSubmitting}
          >
            {manualLabels.unsubscribe}
          </button>
        )}
      </div>
    </div>
  );

  const handleOverlayClick = () => {
    if (!isSubmitting) {
      setIsOpen(false);
    }
  };

  if (!isOpen) {
    return renderManualPanel();
  }

  return (
    <>
      {renderManualPanel()}
      <div
        className="modal-overlay push-modal-overlay"
        role="dialog"
        aria-modal="true"
        onClick={handleOverlayClick}
      >
        <section
          className="card modal-card push-modal"
          onClick={(event) => event.stopPropagation()}
        >
        <button
          type="button"
          className="push-modal-close"
          aria-label={t.pushPromptClose}
          onClick={() => setIsOpen(false)}
          disabled={isSubmitting}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6l-12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <div className="card-header">
          <div>
            <h3 className="title">{t.pushPromptTitle}</h3>
            <p className="subtitle">{t.pushPromptDescription}</p>
          </div>
        </div>

        {isIOS() && !isStandalone() && (
          <div className="alert">{t.pushPromptIosHint}</div>
        )}
        {isDenied && <div className="alert">{t.pushPromptDeniedHint}</div>}

        <div className="push-types">
          <p className="muted">{t.pushPromptTypes}</p>
          <label className="push-type">
            <input
              type="checkbox"
              checked={types.lowStock}
              onChange={() => updateType("lowStock")}
            />
            {t.pushPromptTypeLowStock}
          </label>
          <label className="push-type">
            <input
              type="checkbox"
              checked={types.ready}
              onChange={() => updateType("ready")}
            />
            {t.pushPromptTypeReady}
          </label>
          <label className="push-type">
            <input
              type="checkbox"
              checked={types.importErrors}
              onChange={() => updateType("importErrors")}
            />
            {t.pushPromptTypeImportErrors}
          </label>
          <label className="push-type">
            <input
              type="checkbox"
              checked={types.stockChange}
              onChange={() => updateType("stockChange")}
            />
            {t.pushPromptTypeStockChange}
          </label>
        </div>

        <ErrorBanner message={error} onClose={() => setError(null)} lang={activeLang} />

        <div className="form-actions">
          <button
            type="button"
            className="button"
            onClick={handleEnable}
            disabled={isSubmitting}
          >
            {t.pushPromptEnable}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={handleLater}
            disabled={isSubmitting}
          >
            {t.pushPromptLater}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={handleDeny}
            disabled={isSubmitting}
          >
            {t.pushPromptDecline}
          </button>
        </div>
      </section>
      </div>
    </>
  );
}
