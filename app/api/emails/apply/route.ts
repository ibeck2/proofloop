import { sendNotification } from "@/lib/email/notifyServer";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return sendNotification(request, "apply");
}
