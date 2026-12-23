import { NextRequest } from 'next/server';
import { openai } from '@ai-sdk/openai';
import { streamText } from 'ai';

export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  if (!process.env.OPENAI_API_KEY) return Response.json({ error: 'AI service is not configured yet. Add OPENAI_API_KEY on the server.' }, { status: 503 });
  try {
    const body = await request.json();
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!messages.length || messages.length > 40) return Response.json({ error: 'Send between 1 and 40 messages.' }, { status: 400 });
    const safeMessages = messages.filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').map((m: any) => ({ role: m.role, content: m.content.slice(0, 12000) }));
    if (!safeMessages.length) return Response.json({ error: 'No valid messages provided.' }, { status: 400 });
    const result = streamText({ model: openai('gpt-4o-mini'), system: 'You are NepGPT, a friendly, accurate and helpful AI assistant. Be clear and honest when uncertain.', messages: safeMessages });
    return result.toDataStreamResponse();
  } catch { return Response.json({ error: 'Unable to process this request.' }, { status: 500 }); }
}
