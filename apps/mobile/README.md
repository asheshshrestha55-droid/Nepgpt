# NepGPT Mobile

The Expo app shares the NepGPT web backend. It does not contain an AI provider key.

## Connect to the backend
Set `EXPO_PUBLIC_API_URL` to the deployed web app's origin, without a trailing slash. Example:

```env
EXPO_PUBLIC_API_URL=https://your-nepgpt-site.example
```

The app sends chat messages to `/api/chat` and requests a JSON response. The backend calls Groq using its server-only `GROQ_API_KEY`.

Never put `GROQ_API_KEY` in an `EXPO_PUBLIC_*` variable or in the mobile app.
