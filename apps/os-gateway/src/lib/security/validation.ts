import { NextResponse } from "next/server";
import { z, ZodError, ZodType } from "zod";

export function formatZodError(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request payload.";
  const path = issue.path.length ? issue.path.join(".") : "request";
  return `${path}: ${issue.message}`;
}

export async function parseAndValidateJson<T>(
  req: Request,
  schema: ZodType<T>
): Promise<{ data: T } | { response: NextResponse }> {
  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object") {
    return {
      response: NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      ),
    };
  }

  return { data: parsed.data };
}

export { z };
