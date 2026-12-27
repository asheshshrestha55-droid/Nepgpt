# NepGPT

NepGPT is a cross-platform worldwide AI assistant for web, Android and iOS.

## MVP architecture
- `apps/web`: Next.js web app and server-side AI API
- `apps/mobile`: Expo / React Native
- Groq API: OpenAI-compatible chat API; the secret key stays on the server
- PostgreSQL (Neon): planned for accounts, persistent conversations, and user feedback

## Web quick start
1. Copy `apps/web/.env.example` to `apps/web/.env.local`.
2. Create a Groq API key at https://console.groq.com/keys and set `GROQ_API_KEY` in `apps/web/.env.local`.
3. Run `npm install` from the repository root, then `npm run dev`.
4. Open http://localhost:3000.

The web chat uses Groq model `openai/gpt-oss-20b` through Groq's OpenAI-compatible API. The server supports streaming for the website and JSON replies for the mobile client. Groq's free plan has model-specific rate limits; check your account's Limits page before public launch.

## Knowledge engine v1
- `apps/web/lib/knowledge.ts` contains a small, reviewed starter library and keyword-based retrieval.
- Each user question is matched against the library; the most relevant excerpts are added to the server-side system context.
- `GET /api/knowledge` lists supported languages, knowledge categories, and the current document catalog.
- Supported response languages are English, Nepali, Hindi, Bengali, Chinese, and Japanese.
- The assistant is instructed to be transparent about uncertainty and not invent live news or changing facts.

This is retrieval-augmented generation (RAG), not model-weight training. The starter library is intentionally small. Expand it with reviewed, factual documents and source metadata before relying on it for specialist topics. Do not upload copyrighted books or private/personal data without the necessary rights and consent.

## Mobile
The Expo client calls the same web API. Set `EXPO_PUBLIC_API_URL` to the deployed web origin (for example, `https://nepgpt.onrender.com`), without a trailing slash. See `apps/mobile/README.md`.

## Next milestones
- Persistent conversations, accounts, and user feedback using a dedicated NepGPT database.
- Admin-only knowledge document ingestion with source, license, and review metadata.
- Stronger semantic/vector retrieval and live, cited web search for current affairs.
- Expanded on-device subject library covering mathematics, biology, physics, chemistry, computer science, critical thinking, study skills, science, and Nepal knowledge in English, Nepali, Hindi, and Japanese.
- Automated multilingual retrieval, offline arithmetic, retrieval, safety, and regression tests.

## Deployment
The Render web service needs `GROQ_API_KEY` configured as a server-side environment variable. Never commit API keys or expose them through `NEXT_PUBLIC_*` variables.
