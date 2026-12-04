import { NextRequest, NextResponse } from "next/server";

/**
 * BFF do Copiloto (ADR-006): repassa o turno ao almotos-ai com o JWT do usuário e a
 * INTERNAL_API_KEY (só no servidor; o navegador nunca vê). Devolve o stream como veio.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function aiBaseUrl() {
  return (process.env.ALMOTOS_AI_URL ?? "").trim().replace(/\/+$/, "");
}

export async function POST(request: NextRequest) {
  const base = aiBaseUrl();
  const key = (process.env.INTERNAL_API_KEY ?? "").trim();
  if (!base || !key) {
    return NextResponse.json({ error: "Copiloto não configurado neste ambiente." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(authorization)) {
    return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/v1/internal/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization,
        "x-internal-api-key": key,
      },
      body: await request.text(),
      signal: request.signal,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "O Copiloto está fora do ar. Tente em instantes." }, { status: 502 });
  }

  const headers = new Headers({ "cache-control": "no-store" });
  for (const name of ["content-type", "x-vercel-ai-data-stream"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
