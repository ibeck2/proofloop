import { handleFresherRegistration } from "@/lib/freshers/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleFresherRegistration(request);
}
