# NepGPT

NepGPT is a cross-platform AI assistant for web, Android and iOS.

## MVP architecture
- `apps/web`: Next.js web app and server-side AI API
- `apps/mobile`: Expo / React Native app
- PostgreSQL (Neon) for accounts and persistent conversations (next milestone)
- OpenAI API key stays on the server

## Web quick start
1. Copy `apps/web/.env.example` to `apps/web/.env.local`.
2. Set `OPENAI_API_KEY`.
3. Run `npm install` then `npm run dev`.
4. Open http://localhost:3000.

The initial MVP includes a responsive chat UI and a server-side streaming AI endpoint. Authentication, database persistence, usage limits and mobile API integration are the next implementation milestones.

## Mobile
See `apps/mobile/README.md` for Expo setup.