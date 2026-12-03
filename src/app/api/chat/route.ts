import { NextRequest, NextResponse } from "next/server";
import { answerBinaHubChat, redactChatText } from "@/lib/chat-assistant";
import { createServerSupabase } from "@/lib/supabase";
import { ChatRequestSchema } from "@/lib/validations";
import { corsHeadersFromRequest } from "@/lib/cors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createOpaqueToken, hashOpaqueToken, opaqueTokenMatches } from "@/lib/secure-token";
import { z } from "zod";

export const maxDuration = 30;

const historySchema = z.array(z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  timestamp: z.string().max(64).optional(),
}));

export function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeadersFromRequest(req) });
}

export async function POST(req: NextRequest) {
  const headers = { ...corsHeadersFromRequest(req), "Cache-Control": "private, no-store" };
  const errorResponse = (code: string, status: number) => NextResponse.json({ success: false, code }, { status, headers });

  try {
    const limited = await enforceRateLimit(req, "chat", 20, 60 * 60);
    if (limited) {
      for (const [key, value] of Object.entries(headers)) limited.headers.set(key, value);
      return limited;
    }
    const raw = await req.json().catch(() => null);
    const parsed = ChatRequestSchema.safeParse(raw);
    if (!parsed.success) return errorResponse("CHAT_INVALID_MESSAGE", 400);

    const { message, sessionId, sessionToken, history, context } = parsed.data;
    const supabase = createServerSupabase();
    let sessionHistory: unknown;

    if (sessionId) {
      if (!sessionToken) return errorResponse("CHAT_SESSION_INVALID", 403);
      const { data, error } = await supabase.from("chat_sessions")
        .select("id, messages, session_secret_hash")
        .eq("id", sessionId).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error) return errorResponse("CHAT_SESSION_UNAVAILABLE", 503);
      if (!data || !opaqueTokenMatches(sessionToken, data.session_secret_hash)) return errorResponse("CHAT_SESSION_INVALID", 403);
      sessionHistory = data.messages;
    }

    const prior = (historySchema.safeParse(sessionId ? sessionHistory : history).data ?? []).slice(-28).map(turn => ({
      ...turn, content: redactChatText(turn.content).slice(0, 8000),
    }));
    const question = redactChatText(message);
    const answer = await answerBinaHubChat(question, prior, context?.locale);
    const now = new Date().toISOString();
    const messages = [...prior, { role: "user", content: question, timestamp: now },
      { role: "assistant", content: answer.response, timestamp: now }];

    if (sessionId) {
      const { error } = await supabase.from("chat_sessions").update({ messages, updated_at: now }).eq("id", sessionId);
      if (error) console.warn("[Chat] Could not update session", error.code);
      return NextResponse.json({ success: true, ...answer, sessionId }, { headers });
    }

    const token = createOpaqueToken();
    const { data, error } = await supabase.from("chat_sessions")
      .insert({ messages, session_secret_hash: hashOpaqueToken(token) }).select("id").single();
    if (error || !data?.id) {
      console.warn("[Chat] Could not create session", error?.code);
      return NextResponse.json({ success: true, ...answer }, { headers });
    }
    return NextResponse.json({ success: true, ...answer, sessionId: data.id, sessionToken: token }, { headers });
  } catch {
    console.error("[Chat] Request failed before a response could be saved");
    return errorResponse("CHAT_UNAVAILABLE", 500);
  }
}
