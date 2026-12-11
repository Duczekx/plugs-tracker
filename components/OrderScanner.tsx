"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Worker } from "tesseract.js";
import type { Lang } from "@/lib/i18n";
import { matchesOrderNumber, parseOrderNumbers, type OrderNumber } from "@/lib/order-photo";

type Order = { id: number; companyName: string; street: string; city: string; status: string;
  items: Array<{ model: string; serialNumber: number; buildNumber: string }> };
type MatchedOrder = Order & { matchedNumber: OrderNumber };
const subscribe = () => () => {};
const copy = {
  pl: { camera: "Skanuj zamówienie", title: "Znajdź zamówienie", hint: "Zrób zdjęcie kartki z zamówieniem. Oznaczenie „Typ Nr.” powinno być ostre i dobrze oświetlone.",
    take: "Zrób zdjęcie", gallery: "Wybierz zdjęcie", close: "Zamknij skaner", reading: "Odczytuję numer…", number: "Numer typu i Bau-Nr", search: "Szukaj zamówienia",
    privacy: "Zdjęcie jest odczytywane na tym urządzeniu. Nie wysyłamy go ani nie zapisujemy na serwerze.", noNumber: "Nie odczytano numeru. Zrób bliższe zdjęcie oznaczenia „Typ Nr.” lub wpisz numer poniżej.",
    none: "Nie znaleziono pasującego zamówienia. Sprawdź odczytany numer lub wpisz go ręcznie.", found: "Pasujące zamówienia", open: "Otwórz zamówienie", invalid: "Wpisz pełny numer, np. 1203-778.",
    failed: "Nie udało się odczytać zdjęcia. Spróbuj ponownie, wybierz zdjęcie JPG/PNG lub wpisz numer ręcznie.", loadFailed: "Nie udało się pobrać zamówień. Sprawdź połączenie i spróbuj ponownie.",
    reserved: "Zarezerwowane", ready: "Gotowe do wysyłki", sent: "Wysłane", large: "Zdjęcie jest za duże. Wybierz plik do 25 MB.", loading: "Szukam…" },
  de: { camera: "Auftrag scannen", title: "Auftrag finden", hint: "Fotografieren Sie den Lieferschein. Die Angabe „Typ Nr.“ muss scharf und gut beleuchtet sein.",
    take: "Foto aufnehmen", gallery: "Foto auswählen", close: "Scanner schließen", reading: "Nummer wird gelesen…", number: "Typnummer und Bau-Nr", search: "Auftrag suchen",
    privacy: "Das Foto wird auf diesem Gerät ausgewertet. Es wird nicht an den Server gesendet oder dort gespeichert.", noNumber: "Keine Nummer erkannt. Fotografieren Sie „Typ Nr.“ aus der Nähe oder geben Sie die Nummer unten ein.",
    none: "Kein passender Auftrag gefunden. Bitte die erkannte Nummer prüfen oder manuell eingeben.", found: "Passende Aufträge", open: "Auftrag öffnen", invalid: "Vollständige Nummer eingeben, z. B. 1203-778.",
    failed: "Das Foto konnte nicht gelesen werden. Erneut versuchen, JPG/PNG auswählen oder die Nummer manuell eingeben.", loadFailed: "Aufträge konnten nicht geladen werden. Verbindung prüfen und erneut versuchen.",
    reserved: "Reserviert", ready: "Versandbereit", sent: "Gesendet", large: "Das Foto ist zu groß. Bitte maximal 25 MB auswählen.", loading: "Suche…" },
};

export default function OrderScanner({ lang }: { lang: Lang }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState("");
  const [number, setNumber] = useState("");
  const [message, setMessage] = useState("");
  const [orders, setOrders] = useState<MatchedOrder[]>([]);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const worker = useRef<Worker | null>(null);
  const photoUrl = useRef("");
  const generation = useRef(0);
  const t = copy[lang];

  const close = () => {
    generation.current++;
    void worker.current?.terminate().catch(() => {});
    worker.current = null;
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = "";
    setOpen(false); setBusy(false); setSearching(false); setPreview(""); setOrders([]); setMessage(""); setNumber("");
    trigger.current?.focus();
  };
  useEffect(() => () => {
    generation.current++;
    void worker.current?.terminate().catch(() => {});
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  const search = async (numbers: OrderNumber[], token = generation.current) => {
    setMessage(""); setSearching(true); setOrders([]);
    try {
      const response = await fetch("/api/shipments", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load orders");
      const all: Order[] = await response.json();
      if (token !== generation.current) return;
      const found = all.flatMap(order => {
        const matchedNumber = numbers.find(n => order.items.some(item => matchesOrderNumber(item, n)));
        return matchedNumber ? [{ ...order, matchedNumber }] : [];
      });
      setOrders(found);
      if (found.length) setNumber(`${found[0].matchedNumber.serialNumber}-${found[0].matchedNumber.buildNumber}`);
      if (!found.length) setMessage(t.none);
    } catch { if (token === generation.current) setMessage(t.loadFailed); }
    finally { if (token === generation.current) setSearching(false); }
  };

  const readPhoto = async (file?: File) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setMessage(t.large); return; }
    const token = ++generation.current;
    setBusy(true); setMessage(""); setOrders([]); setNumber(""); setProgress(0);
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    const url = URL.createObjectURL(file);
    photoUrl.current = url; setPreview(url);
    let activeWorker: Worker | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 2600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas");
      context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.filter = "grayscale(1) contrast(1.25)";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (token !== generation.current) return;
      const { createWorker, OEM, PSM } = await import("tesseract.js");
      activeWorker = await createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr", workerBlobURL: false,
        logger: event => { if (token === generation.current && event.status === "recognizing text") setProgress(Math.round(event.progress * 100)); },
      });
      if (token !== generation.current) return;
      worker.current = activeWorker;
      await activeWorker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      const result = await Promise.race([activeWorker.recognize(canvas), new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Recognition timeout")), 60000);
      })]);
      if (token !== generation.current) return;
      const numbers = parseOrderNumbers(result.data.text);
      if (!numbers.length) { setMessage(t.noNumber); return; }
      setNumber(`${numbers[0].serialNumber}-${numbers[0].buildNumber}`);
      await search(numbers, token);
    } catch { if (token === generation.current) setMessage(t.failed); }
    finally {
      if (timeout) clearTimeout(timeout);
      await activeWorker?.terminate().catch(() => {});
      if (worker.current === activeWorker) worker.current = null;
      if (token === generation.current) setBusy(false);
    }
  };
  if (!mounted) return null;
  return createPortal(<>
    <button className="order-camera-fab" ref={trigger} type="button" onClick={() => setOpen(true)} aria-label={t.camera} title={t.camera}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h4l2-3h4l2 3h4v14H4z" /><circle cx="12" cy="12" r="4" /></svg><span>{lang === "pl" ? "Skanuj" : "Scannen"}</span>
    </button>
    {open && <div className="order-scanner-overlay" onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <section ref={panel} className="order-scanner-panel" role="dialog" aria-modal="true" aria-labelledby="scanner-title" tabIndex={-1}
        onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); close(); }
          if (event.key === "Tab") {
            const elements = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([hidden]), a[href]')];
            const first = elements[0], last = elements[elements.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }
        }}>
        <div className="order-scanner-header"><div><span className="workspace-caption">{lang === "pl" ? "WYSZUKIWANIE ZE ZDJĘCIA" : "FOTOSUCHE"}</span><h2 id="scanner-title">{t.title}</h2></div><button type="button" onClick={close} aria-label={t.close}>×</button></div>
        <p className="order-scanner-hint">{t.hint}</p>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => { void readPhoto(event.target.files?.[0]); event.target.value = ""; }} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={event => { void readPhoto(event.target.files?.[0]); event.target.value = ""; }} />
        <div className="order-scanner-actions"><button className="button" type="button" disabled={busy || searching} onClick={() => camera.current?.click()}>{t.take}</button><button className="button button-ghost" type="button" disabled={busy || searching} onClick={() => gallery.current?.click()}>{t.gallery}</button></div>
        {preview && <img className="order-scanner-preview" src={preview} alt={lang === "pl" ? "Zdjęcie zamówienia" : "Foto des Auftrags"} />}
        {busy && <div className="order-scanner-progress" role="status"><span>{t.reading} {progress}%</span><progress max="100" value={progress} /></div>}
        {message && <p className="order-scanner-message" role="status">{message}</p>}
        <form className="order-scanner-search" onSubmit={event => { event.preventDefault(); const numbers = parseOrderNumbers(number); if (!numbers.length) setMessage(t.invalid); else void search(numbers); }}>
          <label htmlFor="scanner-number">{t.number}</label><input id="scanner-number" value={number} placeholder="1203-778" onChange={event => setNumber(event.target.value)} disabled={busy || searching} />
          <button type="submit" className="button button-ghost" disabled={busy || searching}>{searching ? t.loading : t.search}</button>
        </form>
        {orders.length > 0 && <div className="order-scanner-results"><h3>{t.found}</h3>{orders.map(order => <button key={order.id} type="button" onClick={() => {
          const item = order.items.find(i => matchesOrderNumber(i, order.matchedNumber))!;
          const query = new URLSearchParams({ serialNumber: String(item.serialNumber), buildNumber: item.buildNumber, order: String(order.id), scan: String(Date.now()) });
          close(); router.push(`/sent?${query}#shipment-${order.id}`);
        }}><strong>{order.companyName}</strong><span>{order.street}, {order.city}</span><span>{order.items.map(i => `${i.model.replace("_", " ")} ${i.serialNumber}-${i.buildNumber}`).join(" · ")}</span><small>{order.status === "READY" ? t.ready : order.status === "SENT" ? t.sent : t.reserved} · {t.open} →</small></button>)}</div>}
        <p className="order-scanner-privacy">{t.privacy}</p>
      </section>
    </div>}
  </>, document.body);
}
