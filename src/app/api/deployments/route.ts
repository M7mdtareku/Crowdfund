import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const filePath = resolve(process.cwd(), "src/lib/deployments.json");
    const data = JSON.parse(readFileSync(filePath, "utf8"));
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({});
  }
}
