# NepGPT Mobile

The Expo app connects to the deployed NepGPT web API. It does not contain an AI provider key.

## Backend connection

The mobile client uses `EXPO_PUBLIC_API_URL`. The default and EAS build profiles point to:

```text
https://nepgpt.onrender.com
```

The app calls `/api/chat` and requests a JSON response. The backend calls Groq using its server-only `GROQ_API_KEY`.

Never put `GROQ_API_KEY` in an `EXPO_PUBLIC_*` variable or in the mobile app.

## Build an installable Android APK

1. Install the EAS CLI: `npm install --global eas-cli` (or use `npx eas-cli@latest`).
2. From this directory, sign in to the Expo account that will own the app: `npx eas-cli@latest login`.
3. Link this app to that Expo account once: `npx eas-cli@latest init`. Keep the generated `extra.eas.projectId` in `app.json`.
4. From this directory, create the Android preview APK: `npx eas-cli@latest build --platform android --profile preview`.
5. When the build finishes, use the EAS build page's install link on the Android phone.

The `preview` profile uses internal distribution and explicitly requests an APK. It is for direct testing and is not a Google Play Store release. The `production` profile is configured for an Android App Bundle (`.aab`) for a future Play Store release.

EAS cloud builds use account build resources and may be subject to Expo plan limits. Android signing credentials can be created and stored by EAS; do not commit keystores or credentials files.
