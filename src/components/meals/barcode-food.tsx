"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, ScanBarcode, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { api } from "@/lib/client/api";
import type { LoggedItem } from "./ai-sheets";

interface BarcodeFoodResult {
  id: string; name: string; brand: string | null; source: LoggedItem["nutrition_source"]; confidence: LoggedItem["confidence"];
  per100g: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null };
  category: LoggedItem["grocery_category"]; serving: { quantity: number; unit: string; grams: number } | null;
}

interface DetectorLike { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorCtor = new (o: { formats: string[] }) => DetectorLike;
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Scan (camera) or type a barcode, look it up in Open Food Facts, pick an amount. */
export function BarcodeFood({ onReady }: { onReady: (v: { description: string; items: LoggedItem[] } | null) => void }) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [food, setFood] = useState<BarcodeFoodResult | null>(null);
  const [unit, setUnit] = useState<"serving" | "g">("g");
  const [amount, setAmount] = useState("100");
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => () => stopRef.current(), []);

  async function lookup(raw: string) {
    const c = raw.replace(/\D/g, "");
    setCode(c);
    setError(null);
    setFood(null);
    onReady(null);
    setBusy(true);
    try {
      const r = await api<{ food: BarcodeFoodResult }>(`/api/foods/barcode/${encodeURIComponent(c)}`);
      setFood(r.food);
      if (r.food.serving) { setUnit("serving"); setAmount("1"); } else { setUnit("g"); setAmount("100"); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function startScan() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) return setError("This browser can't use the camera here. Type the digits under the barcode instead.");
    setScanning(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch {
      setScanning(false);
      return setError("Camera access wasn't allowed. Type the digits under the barcode instead.");
    }
    const video = videoRef.current!;
    video.srcObject = stream;
    await video.play().catch(() => {});
    let stopped = false;
    const stop = () => { stopped = true; stream.getTracks().forEach((t) => t.stop()); setScanning(false); };
    stopRef.current = stop;
    const found = (value: string) => { if (stopped) return; stop(); void lookup(value); };

    const Native = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (Native) {
      const det = new Native({ formats: FORMATS });
      const tick = async () => {
        if (stopped) return;
        try {
          const codes = await det.detect(video);
          if (codes[0]?.rawValue) return found(codes[0].rawValue);
        } catch { /* keep trying */ }
        setTimeout(tick, 250);
      };
      void tick();
      return;
    }
    // Fallback for browsers without BarcodeDetector (e.g. Safari, Firefox).
    const { BrowserMultiFormatReader } = await import("@zxing/browser");
    const reader = new BrowserMultiFormatReader();
    const controls = await reader.decodeFromVideoElement(video, (result) => { if (result) found(result.getText()); });
    const prev = stop;
    stopRef.current = () => { controls.stop(); prev(); };
    if (stopped) controls.stop();
  }

  const grams = food ? (unit === "serving" && food.serving ? Number(amount) * food.serving.grams : Number(amount)) : NaN;
  const ok = food && Number.isFinite(grams) && grams > 0 && grams <= 5000;
  useEffect(() => {
    if (!food || !ok) return onReady(null);
    const f = grams / 100;
    const name = [food.brand, food.name].filter(Boolean).join(" ");
    onReady({
      description: name,
      items: [{
        name, quantity: unit === "serving" ? Number(amount) : round1(grams), unit: unit === "serving" ? "serving" : "g", grams: round1(grams),
        kcal: Math.round(food.per100g.kcal * f), protein_g: round1(food.per100g.protein_g * f),
        carbs_g: food.per100g.carbs_g == null ? null : round1(food.per100g.carbs_g * f), fat_g: food.per100g.fat_g == null ? null : round1(food.per100g.fat_g * f),
        nutrition_source: food.source, confidence: food.confidence, grocery_category: food.category,
      }],
    });
  }, [food, ok, grams, unit, amount, onReady]);

  return (
    <div className="space-y-3">
      <div className={scanning ? "relative overflow-hidden rounded-2xl bg-black" : "hidden"}>
        <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-terracotta/80" />
        <Button size="icon-sm" variant="secondary" aria-label="Stop scanning" className="absolute right-2 top-2" onClick={() => stopRef.current()}><X /></Button>
      </div>
      {!scanning && <Button variant="outline" className="w-full" onClick={startScan}><Camera /> Scan with camera</Button>}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void lookup(code); }}>
        <Field label="Or type the barcode number" className="flex-1"><Input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="3017620422003" /></Field>
        <Button type="submit" variant="secondary" loading={busy} disabled={!/^\d{6,14}$/.test(code.replace(/\D/g, ""))}><ScanBarcode /> Look up</Button>
      </form>
      {error && <p className="rounded-xl bg-terracotta-soft/60 p-3 text-sm">{error}</p>}
      {food && (
        <div className="space-y-3 rounded-2xl border border-border p-3">
          <div>
            <p className="font-medium">{food.name}</p>
            <p className="text-xs text-muted">{food.brand ? `${food.brand} · ` : ""}Open Food Facts · per 100 g: {Math.round(food.per100g.kcal)} kcal, {round1(food.per100g.protein_g)} g protein. Values come from the product label as submitted to Open Food Facts; check the package if something looks off.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field label="Unit">
              <Select value={unit} onChange={(e) => { const u = e.target.value as "serving" | "g"; setUnit(u); setAmount(u === "serving" ? "1" : String(food.serving?.grams ?? 100)); }}>
                {food.serving && <option value="serving">Serving ({food.serving.grams} g)</option>}
                <option value="g">Grams</option>
              </Select>
            </Field>
          </div>
          {ok && <p className="text-sm">That&apos;s about <b>{Math.round(food.per100g.kcal * grams / 100)} kcal</b> and <b>{round1(food.per100g.protein_g * grams / 100)} g protein</b>.</p>}
        </div>
      )}
    </div>
  );
}
