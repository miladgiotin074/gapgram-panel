import { NextResponse } from "next/server";
import { buildStats, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = await readStore();
  return NextResponse.json(buildStats(store));
}
