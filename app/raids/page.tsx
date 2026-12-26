"use client";

import { useState } from "react";
import Tesseract from "tesseract.js";

interface RaidFormData {
  ign: string;
  murid: string;
  rank: string;
  totalScore: string;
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

export default function RaidsPage() {
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const [formData, setFormData] = useState<RaidFormData>({
    ign: "",
    murid: "",
    rank: "",
    totalScore: "",
    lightScore: "",
    heavyScore: "",
    elasticScore: "",
  });

  // Memotong area spesifik (ROI), upscale 3x, dan meningkatkan kontras hitam-putih
  const cropAndEnhance = (img: HTMLImageElement, box: CropBox): string => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;

    const scale = 3;
    canvas.width = Math.max(1, Math.floor(box.w * scale));
    canvas.height = Math.max(1, Math.floor(box.h * scale));

    ctx.drawImage(
      img,
      box.x,
      box.y,
      box.w,
      box.h,
      0,
      0,
      canvas.width,
      canvas.height
    );

    // Grayscale + High Contrast
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const contrast = 1.45;
    const intercept = 128 * (1 - contrast);

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const adjusted = Math.min(255, Math.max(0, gray * contrast + intercept));
      data[i] = adjusted;
      data[i + 1] = adjusted;
      data[i + 2] = adjusted;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setImagePreview(previewUrl);
    setIsScanning(true);
    setSubmitted(false);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const imageObj = new Image();
        imageObj.onload = () => resolve(imageObj);
        imageObj.onerror = reject;
        imageObj.src = previewUrl;
      });

      const W = img.width;
      const H = img.height;
      const centerX = W / 2;

      // 1. Area Rank & Total Score Baris 1 (Contoh: Rank 139 & 105,129,968)
      const row1RankScoreBox: CropBox = {
        x: centerX - 0.26 * H,
        y: 0.355 * H,
        w: 0.32 * H,
        h: 0.155 * H,
      };

      // 2. Area Rincian Armor Baris 1 (Light, Heavy, Elastic)
      const row1ArmorBox: CropBox = {
        x: centerX + 0.07 * H,
        y: 0.36 * H,
        w: 0.66 * H,
        h: 0.145 * H,
      };

      setScanStep("1/2 Memindai Rank & Total Score...");
      const resRankScore = await Tesseract.recognize(
        cropAndEnhance(img, row1RankScoreBox),
        "eng"
      );

      setScanStep("2/2 Memindai Skor Light / Heavy / Elastic...");
      const resArmor = await Tesseract.recognize(
        cropAndEnhance(img, row1ArmorBox),
        "eng"
      );

      // Ekstrak Rank & Total Score
      const rankScoreText = resRankScore.data.text;
      const rankMatch = rankScoreText.match(/Rank\s*#?\s*(\d{1,6})/i);
      const totalScoreMatch = rankScoreText.match(/\b\d{2,3}[,.]\d{3}[,.]\d{3}\b/);

      // Ekstrak 3 Skor Armor
      const armorText = resArmor.data.text;
      const armorScores = (
        armorText.match(/\b\d{2}[,.]\d{3}[,.]\d{3}\b/g) || []
      ).map((s) => s.replace(/\./g, ","));

      // Update hanya kolom Rank dan Skor, pertahankan isian manual IGN & Level
      setFormData((prev) => ({
        ...prev,
        rank: rankMatch ? rankMatch[1] : "",
        totalScore: totalScoreMatch
          ? totalScoreMatch[0].replace(/\./g, ",")
          : "",
        lightScore: armorScores[0] || "",
        heavyScore: armorScores[1] || "",
        elasticScore: armorScores[2] || "",
      }));
    } catch (error) {
      console.error("OCR Error:", error);
      alert("Gagal memproses gambar. Pastikan gambar tidak terpotong.");
    } finally {
      setIsScanning(false);
      setScanStep("");
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    console.log("Data Raid Terkirim:", formData);
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-black selection:text-white">
      {/* Navbar */}
      <nav className="flex justify-between items-center px-6 py-4 md:px-12 md:py-6 border-b border-black">
        <a href="/" className="font-black text-2xl tracking-tighter uppercase">
          Ex-Snow
        </a>
        <a
          href="/"
          className="text-xs font-bold uppercase tracking-widest border-2 border-black rounded-full px-5 py-2 hover:bg-black hover:text-white transition-colors"
        >
          ← Back to Home
        </a>
      </nav>

      {/* Header */}
      <section className="px-6 md:px-12 pt-12 pb-8 border-b-4 border-black">
        <span className="text-xs font-bold uppercase tracking-widest text-gray-500">
          Grand Assault / Total Assault Submission
        </span>
        <h1 className="text-5xl md:text-8xl font-black uppercase tracking-tighter leading-none mt-2">
          Submit Raid Score
        </h1>
      </section>

      {/* Main Content */}
      <section className="grid grid-cols-1 lg:grid-cols-2 min-h-[70vh]">
        {/* Kolom Kiri: Upload */}
        <div className="p-6 md:p-12 border-b lg:border-b-0 lg:border-r border-black flex flex-col justify-between bg-gray-50">
          <div>
            <h2 className="text-xl font-black uppercase tracking-tight mb-2">
              1. Upload Screenshot Hasil Raid
            </h2>
            <p className="text-sm text-gray-600 mb-6">
              Pastikan Anda sudah menekan tombol <strong>View My Rank</strong> sehingga skor Anda berada di baris paling atas sebelum mengambil screenshot.
            </p>

            <label className="flex flex-col items-center justify-center w-full h-72 border-2 border-dashed border-black rounded-lg cursor-pointer bg-white hover:bg-gray-100 transition-colors overflow-hidden relative">
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Preview Raid"
                  className="w-full h-full object-contain p-2"
                />
              ) : (
                <div className="text-center p-6">
                  <p className="font-black uppercase text-lg mb-1">
                    Klik untuk Pilih Screenshot
                  </p>
                  <p className="text-xs text-gray-500 uppercase tracking-widest">
                    Screenshot Layar Penuh In-Game (Landscape)
                  </p>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>

            {isScanning && (
              <div className="mt-6 p-4 bg-black text-white text-xs font-bold uppercase tracking-widest animate-pulse">
                {scanStep}
              </div>
            )}
          </div>
        </div>

        {/* Kolom Kanan: Form Input & Hasil Scan */}
        <div className="p-6 md:p-12">
          <h2 className="text-xl font-black uppercase tracking-tight mb-2">
            2. Isi Identitas & Verifikasi Skor
          </h2>
          <p className="text-sm text-gray-600 mb-6">
            Isi <strong>Nickname</strong> dan <strong>Level</strong> secara manual, lalu periksa hasil pemindaian skor otomatis di bawahnya.
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Input Manual IGN & Level */}
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-bold uppercase tracking-widest mb-1">
                  Nickname (IGN) <span className="text-[#ff3000]">*</span>
                </label>
                <input
                  type="text"
                  name="ign"
                  value={formData.ign}
                  onChange={handleChange}
                  placeholder=""
                  required
                  className="w-full border-2 border-black px-4 py-3 font-bold focus:outline-none focus:bg-yellow-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest mb-1">
                  Murid <span className="text-[#ff3000]">*</span>
                </label>
                <input
                  type="text"
                  name="murid"
                  value={formData.murid}
                  onChange={handleChange}
                  placeholder="Nama Murid Blue Archive"
                  required
                  className="w-full border-2 border-black px-4 py-3 font-bold focus:outline-none focus:bg-yellow-50"
                />
              </div>
            </div>

            {/* Hasil Auto-Fill OCR: Rank & Total Score */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest mb-1">
                  Current Season Rank
                </label>
                <input
                  type="text"
                  name="rank"
                  value={formData.rank}
                  onChange={handleChange}
                  placeholder=""
                  required
                  className="w-full border-2 border-black px-4 py-3 font-bold focus:outline-none focus:bg-yellow-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest mb-1">
                  Total Points
                </label>
                <input
                  type="text"
                  name="totalScore"
                  value={formData.totalScore}
                  onChange={handleChange}
                  placeholder=""
                  required
                  className="w-full border-2 border-black px-4 py-3 font-bold focus:outline-none focus:bg-yellow-50"
                />
              </div>
            </div>

            {/* Hasil Auto-Fill OCR: Rincian 3 Armor */}
            <div className="pt-2 border-t border-gray-200">
              <span className="block text-xs font-black uppercase tracking-widest mb-3 text-gray-500">
                Rincian Skor Grand Assault
              </span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-widest mb-1 text-red-700">
                    Light Armor
                  </label>
                  <input
                    type="text"
                    name="lightScore"
                    value={formData.lightScore}
                    onChange={handleChange}
                    placeholder=""
                    className="w-full border-2 border-black px-3 py-2.5 font-bold text-sm focus:outline-none focus:bg-red-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-widest mb-1 text-yellow-700">
                    Heavy Armor
                  </label>
                  <input
                    type="text"
                    name="heavyScore"
                    value={formData.heavyScore}
                    onChange={handleChange}
                    placeholder=""
                    className="w-full border-2 border-black px-3 py-2.5 font-bold text-sm focus:outline-none focus:bg-yellow-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-widest mb-1 text-purple-700">
                    Elastic Armor
                  </label>
                  <input
                    type="text"
                    name="elasticScore"
                    value={formData.elasticScore}
                    onChange={handleChange}
                    placeholder=""
                    className="w-full border-2 border-black px-3 py-2.5 font-bold text-sm focus:outline-none focus:bg-purple-50"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isScanning}
              className="w-full bg-black text-white font-black uppercase tracking-widest py-4 mt-4 hover:bg-[#ff3000] hover:text-black transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isScanning ? "Memindai Skor..." : "Submit Raid Score"}
            </button>

            {submitted && (
              <div className="p-4 bg-green-100 border-2 border-green-700 text-green-900 font-bold text-sm">
                Skor berhasil dicatat!
              </div>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}