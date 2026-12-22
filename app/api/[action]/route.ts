import { NextRequest } from "next/server"
import { api, failure } from "@/lib/server/api"
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    return await api(req, (await params).action)
  } catch (e) {
    return failure(e)
  }
}
