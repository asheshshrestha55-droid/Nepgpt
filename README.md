# NepGPT

NepGPT is a cross-platform AI assistant for web, Android and iOS.

## MVP architecture
- `apps/web`: Next.js web app and server-side AI API
- `apps/mobile`: Expo / React Native app
- Groq API: OpenAI-compatible chat API; the secret key stays on the server
- PostgreSQL (Neon) for accounts and persistent conversations (planned next milestone)

## Web quick start
1. Copy `apps/web/.env.example` to `apps/web/.env.local`.
2. Create a Groq API key at https://console.groq.com/keys and set `GROQ_API_KEY` in `apps/web/.env.local`.
3. Run `npm install` from the repository root, then `npm run dev`.
4. Open http://localhost:3000.

The web chat uses Groq model `openai/gpt-oss-20b` through Groq's OpenAI-compatible API. The server supports streaming for the website and JSON replies for the mobile client. Groq's free plan has model-specific rate limits; check your account's Limits page before public launch.

## Mobile
The Expo client calls the same web API. Set `EXPO_PUBLIC_API_URL` to the deployed web origin (for example, your Vercel URL), without a trailing slash. See `apps/mobile/README.md`.

## Current status
The starter chat UI and Groq-backed server route are implemented. Authentication, persistent chat history, abuse protection, production deployment, and end-to-end testing remain to be completed.
