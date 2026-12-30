import { NextResponse } from "next/server";

interface RaidPayload {
  raidType: string;
  ign: string;
  murid: string;
  rank: string;
  totalScore: string;
  difficulty: string;
  lightScore: string;
  heavyScore: string;
  elasticScore: string;
}

function cleanField(value: unknown, maxLength = 100): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export async function POST(request: Request) {
  const webhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL?.trim();

  if (!webhookUrl) {
    return NextResponse.json(
      {
        error:
          "Konfigurasi GOOGLE_SHEET_WEBHOOK_URL belum disetel di environment server (.env.local).",
      },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Format data tidak valid." },
      { status: 400 }
    );
  }

  const rawType = cleanField(body.raidType, 20).toLowerCase();
  const isTotal = rawType === "total";

  const payload: RaidPayload = {
    raidType: isTotal ? "Total Assault" : "Grand Assault",
    ign: cleanField(body.ign, 60),
    murid: cleanField(body.murid, 60),
    rank: cleanField(body.rank, 20),
    totalScore: cleanField(body.totalScore, 30),
    difficulty: isTotal ? cleanField(body.difficulty, 20) : "",
    lightScore: isTotal ? "" : cleanField(body.lightScore, 30),
    heavyScore: isTotal ? "" : cleanField(body.heavyScore, 30),
    elasticScore: isTotal ? "" : cleanField(body.elasticScore, 30),
  };

  if (!payload.ign || !payload.murid || !payload.rank || !payload.totalScore) {
    return NextResponse.json(
      { error: "IGN, Murid, Current Season Rank, dan Total Points wajib diisi." },
      { status: 400 }
    );
  }

  const token = process.env.GOOGLE_SHEET_TOKEN?.trim();

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        submittedAt: new Date().toISOString(),
        ...(token ? { token } : {}),
      }),
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await response.text();
    let parsed: { ok?: boolean; error?: string } | null = null;
    try {
      parsed = JSON.parse(rawText) as { ok?: boolean; error?: string };
    } catch {
      parsed = null;
    }

    if (!response.ok || parsed?.ok !== true) {
      // Apps Script answers 200 with an HTML page when the deployed version
      // lacks the handler, so detect it before the generic fallback.
      if (/(Script function not found|Fungsi skrip tidak ditemukan):\s*doPost/i.test(rawText)) {
        return NextResponse.json(
          {
            error:
              "Deployment Apps Script tidak memiliki fungsi doPost. Tempel isi google-apps-script/Code.gs ke editor Apps Script, simpan, lalu Deploy > Manage deployments > Edit > Version: New version > Deploy.",
          },
          { status: 502 }
        );
      }

      if (/accounts\.google\.com|ServiceLogin/i.test(rawText)) {
        return NextResponse.json(
          {
            error:
              "Apps Script meminta login. Ubah deployment Web app ke Execute as: Me dan Who has access: Anyone.",
          },
          { status: 502 }
        );
      }

      const cleanedBody = rawText
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<title[\s\S]*?<\/title>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220);

      const plainHint = parsed?.error || cleanedBody;

      return NextResponse.json(
        {
          error: plainHint
            ? `Google Sheet belum menyimpan data: ${plainHint}`
            : "Google Sheet tidak mengembalikan konfirmasi simpan (ok: true). Periksa deployment Apps Script.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Skor berhasil disimpan ke Google Sheet.",
    });
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");

    return NextResponse.json(
      {
        error: isTimeout
          ? "Koneksi ke Google Sheet timeout. Silakan coba submit ulang."
          : "Gagal menghubungi Google Sheet. Coba lagi beberapa saat.",
      },
      { status: 502 }
    );
  }
}
