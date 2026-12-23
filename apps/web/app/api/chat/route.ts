import { NextRequest } from 'next/server';
import { createOpenAI } from '@ai-sdk/openai';
import { streamText } from 'ai';

export const runtime = 'nodejs';

const MODEL_ID = 'openai/gpt-oss-20b';

export async function POST(request: NextRequest) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'NepGPT AI is not configured. Add GROQ_API_KEY to the web service environment.' },
      { status: 503 },
    );
  }

  try {
    const body = await request.json();
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!messages.length || messages.length > 40) {
      return Response.json({ error: 'Send between 1 and 40 messages.' }, { status: 400 });
    }

    const safeMessages = messages
      .filter((message: any) =>
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string' &&
        message.content.trim().length > 0,
      )
      .map((message: any) => ({
        role: message.role,
        content: message.content.slice(0, 12000),
      }));

    if (!safeMessages.length) {
      return Response.json({ error: 'No valid messages provided.' }, { status: 400 });
    }

    const groq = createOpenAI({
      apiKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });
    const result = streamText({
      model: groq(MODEL_ID),
      system: 'You are NepGPT, a friendly, accurate and helpful AI assistant. Be clear, practical, and honest when uncertain. Do not claim to have performed actions you cannot perform.',
      messages: safeMessages,
      maxTokens: 2048,
    });

    // Native clients can request a simple JSON response; the web client uses streaming.
    if (body.stream === false) {
      return Response.json({ message: await result.text });
    }

    return result.toDataStreamResponse();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/rate limit|too many requests|429/i.test(message)) {
      return Response.json(
        { error: 'NepGPT is temporarily busy because the free AI usage limit was reached. Please try again later.' },
        { status: 429 },
      );
    }
    return Response.json({ error: 'Unable to process this request. Please try again.' }, { status: 500 });
  }
}
