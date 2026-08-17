import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
    return new NextResponse(null, { status: 204 });
}

export async function HEAD() {
    return new NextResponse(null, { status: 204 });
}
