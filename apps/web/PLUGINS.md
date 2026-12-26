# NepGPT plugins and connectors

NepGPT uses a server-side plugin registry. The Android client only receives safe plugin metadata and sends selected plugin IDs with a chat request. The server intersects those IDs with its own registry; clients cannot submit executable code, arbitrary URLs, or connector credentials.

## Currently available

- **Calculator** — bounded arithmetic parser exposed to the model as a tool.
- **NepGPT Knowledge Library** — searches only approved stored knowledge documents.

## Planned connector slots

The catalog includes disabled placeholders for Web Search, GitHub, Google Drive, Dropbox, Gmail, Calendar, and Notion. They are intentionally marked unavailable until their provider integration, authorization flow, scopes, and tests exist. A catalog entry is not a live connector.

## Add a plugin

1. Add a manifest to `PLUGIN_CATALOG` in `lib/plugins/registry.ts`.
2. For a built-in tool, add a handler to `createEnabledPluginTools` using the AI SDK `tool` helper and a strict JSON schema. Keep the implementation in a dedicated server-only module when it grows.
3. Validate and bound every input. Never accept arbitrary URLs or user-supplied code for execution.
4. Require authentication and account ownership for every connector action. Keep provider secrets on the server; never put API keys or OAuth refresh tokens in the mobile app or source control.
5. For external services, implement OAuth with least-privilege scopes, encrypted per-user token storage, disconnect/revoke support, and explicit confirmation for write actions before marking the connector available.
6. Add regression tests and update the plugin catalog UI. Do not mark an integration available until its end-to-end authorization and action path works.

The chat API executes only tools selected by the user and registered by the server. Tool execution is bounded to three model steps per response.
