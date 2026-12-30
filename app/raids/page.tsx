"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Tesseract from "tesseract.js";

type RaidType = "grand" | "total";

interface RaidFormData {
  raidType: RaidType;
  ign: string;
  murid: string;
  rank: string;
  totalScore: string;
  difficulty: string;
  lightScore: string;
  heavyScore: string;
  elasticScore: string;
}

interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DIFFICULTIES = [
  "Lunatic",
  "Torment",
  "Insane",
  "Extreme",
  "Hardcore",
  "Very Hard",
  "Hard",
  "Normal",
];

const EMPTY_FORM: RaidFormData = {
  raidType: "grand",
  ign: "",
  murid: "",
  rank: "",
  totalScore: "",
  difficulty: "",
  lightScore: "",
  heavyScore: "",
  elasticScore: "",
};

const INPUT_CLASS =
  "w-full border-2 border-black bg-white px-3.5 py-2.5 text-base font-bold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 focus:bg-yellow-50";

function enhanceRegion(
  img: HTMLImageElement,
  box: CropBox,
  scale = 3
): string {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D tidak tersedia.");
  }

  // Upscale agar teks kecil di screenshot terbaca lebih stabil oleh Tesseract.
  canvas.width = Math.max(1, Math.floor(box.w * scale));
  canvas.height = Math.max(1, Math.floor(box.h * scale));
  ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = imageData.data;
  const contrast = 1.45;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < px.length; i += 4) {
    const gray = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const next = Math.min(255, Math.max(0, gray * contrast + intercept));
    px[i] = next;
    px[i + 1] = next;
    px[i + 2] = next;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Gambar gagal dibaca."));
    el.src = src;
  });
}

function normalizeScore(raw: string): string {
  return raw.replace(/\./g, ",");
}

function parseIgn(text: string): string {
  const line =
    text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean) ?? "";
  return line.replace(/^(?:l|1|i)?v\.?\s*\d{1,3}\s*/i, "").trim();
}

function matchDifficulty(text: string): string {
  const found = text.match(
    /\b(Lunatic|Torment|Insane|Extreme|Hardcore|Very\s*Hard|Hard|Normal)\b/i
  );
  if (!found) return "";
  const token = found[1].replace(/\s+/g, " ").toLowerCase();
  return DIFFICULTIES.find((d) => d.toLowerCase() === token) ?? "";
}

export default function RaidsPage() {
  const [formData, setFormData] = useState<RaidFormData>(EMPTY_FORM);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanLabel, setScanLabel] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeScanRef = useRef(0);

  const clearPreview = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const scanId = ++activeScanRef.current;
    clearPreview();

    const nextUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
    setScanError(null);
    setNotice(null);
    setIsScanning(true);

    try {
      const img = await loadImage(nextUrl);
      const centerX = img.width / 2;
      const h = img.height;

      // Koordinat relatif terhadap tinggi gambar untuk modal 16:9 Blue Archive.
      const rankBox: CropBox = {
        x: centerX - 0.26 * h,
        y: 0.355 * h,
        w: 0.32 * h,
        h: 0.155 * h,
      };
      const ignBox: CropBox = {
        x: centerX - 0.38 * h,
        y: 0.505 * h,
        w: 0.85 * h,
        h: 0.065 * h,
      };
      const armorBox: CropBox = {
        x: centerX + 0.07 * h,
        y: 0.36 * h,
        w: 0.66 * h,
        h: 0.145 * h,
      };

      const isTotal = formData.raidType === "total";
      const totalSteps = isTotal ? 2 : 3;

      setScanLabel(`1/${totalSteps} Memindai Rank & Total Score...`);
      const rankRes = await Tesseract.recognize(enhanceRegion(img, rankBox), "eng");
      if (scanId !== activeScanRef.current) return;

      const rankText = rankRes.data.text;
      const rankMatch = rankText.match(/Rank\s*#?\s*(\d{1,6})/i);
      const totalMatch = rankText.match(/\b\d{2,3}[,.]\d{3}[,.]\d{3}\b/);

      setScanLabel(`2/${totalSteps} Memindai Nickname (IGN)...`);
      const ignRes = await Tesseract.recognize(
        enhanceRegion(img, ignBox, 4),
        "eng"
      );
      if (scanId !== activeScanRef.current) return;
      const parsedIgn = parseIgn(ignRes.data.text);

      if (isTotal) {
        const diff = matchDifficulty(rankText);
        setFormData((prev) => ({
          ...prev,
          ign: parsedIgn || prev.ign,
          rank: rankMatch?.[1] ?? "",
          totalScore: totalMatch ? normalizeScore(totalMatch[0]) : "",
          difficulty: diff || prev.difficulty,
        }));
      } else {
        setScanLabel(`3/${totalSteps} Memindai Skor`);
        const armorRes = await Tesseract.recognize(enhanceRegion(img, armorBox), "eng");
        if (scanId !== activeScanRef.current) return;

        const scores = (
          armorRes.data.text.match(/\b\d{1,3}[,.]\d{3}[,.]\d{3}\b/g) ?? []
        ).map(normalizeScore);

        setFormData((prev) => ({
          ...prev,
          ign: parsedIgn || prev.ign,
          rank: rankMatch?.[1] ?? "",
          totalScore: totalMatch ? normalizeScore(totalMatch[0]) : "",
          lightScore: scores[0] ?? "",
          heavyScore: scores[1] ?? "",
          elasticScore: scores[2] ?? "",
        }));
      }
    } catch (err) {
      if (scanId !== activeScanRef.current) return;
      console.error("OCR Error:", err);
      setScanError("Gagal memproses gambar. Pastikan screenshot tidak terpotong.");
    } finally {
      if (scanId === activeScanRef.current) {
        setIsScanning(false);
        setScanLabel("");
      }
    }
  };

  const handleFieldChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (notice) setNotice(null);
  };

  const switchRaidType = (raidType: RaidType) => {
    if (raidType === formData.raidType) return;
    setFormData((prev) => ({ ...prev, raidType }));
    setIsDetailsOpen(true);
    setScanError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setNotice(null);

    const payload =
      formData.raidType === "total"
        ? { ...formData, lightScore: "", heavyScore: "", elasticScore: "" }
        : { ...formData, difficulty: "" };

    try {
      const res = await fetch("/api/raids", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let body: { message?: string; error?: string } = {};
      try {
        body = (await res.json()) as { message?: string; error?: string };
      } catch {
        body = {};
      }

      if (!res.ok) {
        setNotice({
          kind: "error",
          text: body.error ?? "Gagal menyimpan skor. Silakan coba lagi beberapa saat.",
        });
        return;
      }

      setNotice({
        kind: "ok",
        text: body.message ?? "Skor berhasil disimpan.",
      });
      setFormData((prev) => ({ ...EMPTY_FORM, raidType: prev.raidType }));
      clearPreview();
    } catch {
      setNotice({
        kind: "error",
        text: "Gagal terhubung ke server. Periksa koneksi internet lalu coba lagi.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isGrand = formData.raidType === "grand";

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-black selection:text-white">
      <nav className="flex items-center justify-between px-6 py-4 md:px-12 md:py-6 border-b border-black">
        <Link href="/" className="font-black text-2xl tracking-tighter uppercase">
          Ex-Snow
        </Link>
        <Link
          href="/"
          className="text-xs font-bold uppercase tracking-widest border-2 border-black rounded-full px-5 py-2 min-h-[44px] inline-flex items-center hover:bg-black hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
        >
          Back to Home
        </Link>
      </nav>

      <main>
        <section className="px-6 md:px-12 pt-10 pb-8 border-b-4 border-black">
          <h1 className="text-5xl md:text-8xl font-black uppercase tracking-tighter leading-none">
            Submit Raid Score (Beta)
          </h1>
          <p className="mt-3 text-sm md:text-base font-medium text-gray-600">
            Arsip skor Grand Assault dan Total Assault Ex-Snow Community.
          </p>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 min-h-[70vh]">
          <div className="p-6 md:p-12 border-b lg:border-b-0 lg:border-r border-black bg-gray-50 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <h2 className="text-xl font-black uppercase tracking-tight">
                  1. Upload Screenshot
                </h2>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      activeScanRef.current += 1;
                      setIsScanning(false);
                      setScanLabel("");
                      setScanError(null);
                      clearPreview();
                    }}
                    className="min-h-[44px] px-2 text-xs font-bold uppercase underline underline-offset-4 text-gray-700 hover:text-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                  >
                    Hapus
                  </button>
                )}
              </div>
              <p className="text-sm text-gray-600 mb-6">
                Tekan <strong>View My Rank</strong> di game sebelum mengambil screenshot.
              </p>

              <label
                htmlFor="raid-screenshot"
                className="flex flex-col items-center justify-center w-full h-72 border-2 border-dashed border-black rounded-lg cursor-pointer bg-white hover:bg-gray-100 focus-within:ring-2 focus-within:ring-black focus-within:ring-offset-2 transition-colors overflow-hidden relative"
              >
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Preview Raid"
                    className="w-full h-full object-contain p-2"
                  />
                ) : (
                  <div className="text-center p-6">
                    <p className="font-black uppercase text-lg mb-1">
                      Klik untuk Pilih Screenshot
                    </p>
                    <p className="text-xs font-medium text-gray-600">
                      Layar penuh in-game (landscape)
                    </p>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  id="raid-screenshot"
                  type="file"
                  accept="image/*"
                  disabled={isScanning || isSubmitting}
                  onChange={handleUpload}
                  className="sr-only"
                />
              </label>

              {isScanning && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-6 p-4 bg-black text-white text-xs font-bold uppercase tracking-wide"
                >
                  {scanLabel}
                </div>
              )}

              {scanError && (
                <div
                  role="alert"
                  className="mt-6 p-4 bg-red-50 border-2 border-red-700 text-red-900 font-bold text-sm"
                >
                  {scanError}
                </div>
              )}
            </div>
          </div>

          <div className="p-6 md:p-12">
            <h2 className="text-xl font-black uppercase tracking-tight mb-2">
              2. Isi Data & Cek Skor
            </h2>
            <p className="text-sm text-gray-600 mb-6">
              Isi atau Ubah data di bawah bila terdapat data yang tidak akurat.
            </p>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="raid-ign"
                    className="block text-xs font-bold uppercase tracking-wide mb-1"
                  >
                    Nickname (IGN) <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="raid-ign"
                    type="text"
                    name="ign"
                    value={formData.ign}
                    onChange={handleFieldChange}
                    required
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="raid-murid"
                    className="block text-xs font-bold uppercase tracking-wide mb-1"
                  >
                    Murid <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="raid-murid"
                    type="text"
                    name="murid"
                    value={formData.murid}
                    onChange={handleFieldChange}
                    placeholder="Contoh: Mimori"
                    required
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="raid-rank"
                    className="block text-xs font-bold uppercase tracking-wide mb-1"
                  >
                    Current Season Rank <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="raid-rank"
                    type="text"
                    inputMode="numeric"
                    name="rank"
                    value={formData.rank}
                    onChange={handleFieldChange}
                    required
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="raid-total-score"
                    className="block text-xs font-bold uppercase tracking-wide mb-1"
                  >
                    Total Points <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="raid-total-score"
                    type="text"
                    inputMode="numeric"
                    name="totalScore"
                    value={formData.totalScore}
                    onChange={handleFieldChange}
                    required
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-gray-300 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={isDetailsOpen}
                    aria-controls="raid-score-details"
                    onClick={() => setIsDetailsOpen((open) => !open)}
                    className="inline-flex items-center gap-2 min-h-[44px] text-xs font-black uppercase tracking-wide text-black hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                  >
                    <span>
                      Rincian Skor {isGrand ? "Grand Assault" : "Total Assault"}
                    </span>
                    <span aria-hidden="true">{isDetailsOpen ? "−" : "+"}</span>
                  </button>

                  <div
                    role="group"
                    aria-label="Pilih jenis raid"
                    className="inline-flex border-2 border-black"
                  >
                    <button
                      type="button"
                      aria-pressed={isGrand}
                      onClick={() => switchRaidType("grand")}
                      className={`px-3 py-2 min-h-[44px] text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black ${
                        isGrand
                          ? "bg-black text-white"
                          : "bg-white text-black hover:bg-gray-100"
                      }`}
                    >
                      Grand Assault
                    </button>
                    <button
                      type="button"
                      aria-pressed={!isGrand}
                      onClick={() => switchRaidType("total")}
                      className={`px-3 py-2 min-h-[44px] text-xs font-bold uppercase tracking-wide border-l-2 border-black cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black ${
                        !isGrand
                          ? "bg-black text-white"
                          : "bg-white text-black hover:bg-gray-100"
                      }`}
                    >
                      Total Assault
                    </button>
                  </div>
                </div>

                {isDetailsOpen && (
                  <div id="raid-score-details">
                    {isGrand ? (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label
                            htmlFor="raid-light-score"
                            className="block text-xs font-bold uppercase tracking-wide mb-1 text-red-700"
                          >
                            Score 1
                          </label>
                          <input
                            id="raid-light-score"
                            type="text"
                            inputMode="numeric"
                            name="lightScore"
                            value={formData.lightScore}
                            onChange={handleFieldChange}
                            className="w-full border-2 border-black bg-white px-3 py-2.5 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 focus:bg-red-50"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="raid-heavy-score"
                            className="block text-xs font-bold uppercase tracking-wide mb-1 text-yellow-700"
                          >
                            Score 2
                          </label>
                          <input
                            id="raid-heavy-score"
                            type="text"
                            inputMode="numeric"
                            name="heavyScore"
                            value={formData.heavyScore}
                            onChange={handleFieldChange}
                            className="w-full border-2 border-black bg-white px-3 py-2.5 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 focus:bg-yellow-50"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="raid-elastic-score"
                            className="block text-xs font-bold uppercase tracking-wide mb-1 text-purple-700"
                          >
                            Score 3
                          </label>
                          <input
                            id="raid-elastic-score"
                            type="text"
                            inputMode="numeric"
                            name="elasticScore"
                            value={formData.elasticScore}
                            onChange={handleFieldChange}
                            className="w-full border-2 border-black bg-white px-3 py-2.5 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1 focus:bg-purple-50"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="raid-difficulty"
                            className="block text-xs font-bold uppercase tracking-wide mb-1"
                          >
                            Difficulty
                          </label>
                          <select
                            id="raid-difficulty"
                            name="difficulty"
                            value={formData.difficulty}
                            onChange={handleFieldChange}
                            className={`${INPUT_CLASS} cursor-pointer`}
                          >
                            <option value="">Pilih Difficulty</option>
                            {DIFFICULTIES.map((diff) => (
                              <option key={diff} value={diff}>
                                {diff}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-sm text-gray-600 self-end">
                          Total Assault hanya menyimpan Rank, Total Points, dan
                          Difficulty.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isScanning || isSubmitting}
                className="w-full bg-black text-white font-black uppercase tracking-widest py-4 mt-4 hover:bg-[#ff3000] hover:text-black transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isScanning
                  ? "Memindai Skor..."
                  : isSubmitting
                    ? "Menyimpan..."
                    : "Submit Raid Score"}
              </button>

              {notice && (
                <div
                  role={notice.kind === "error" ? "alert" : "status"}
                  aria-live="polite"
                  className={
                    notice.kind === "error"
                      ? "p-4 bg-red-50 border-2 border-red-700 text-red-900 font-bold text-sm"
                      : "p-4 bg-green-100 border-2 border-green-700 text-green-900 font-bold text-sm"
                  }
                >
                  {notice.text}
                </div>
              )}
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
