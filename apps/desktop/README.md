# NepGPT Windows Companion (experimental)

This is the first local-PC bridge for NepGPT. It is designed for Windows 10/11 and uses only Node.js built-ins.

## What it can do in this first pass

- Open the approved apps: Calculator, Notepad, File Explorer, Windows Settings, Edge, Chrome, and the default browser.
- Control system volume and media playback keys.
- Lock the PC.

It deliberately does not expose arbitrary PowerShell, shell commands, file deletion, credential access, unattended shutdown, or remote desktop. The app list and actions are fixed in `pc-agent.mjs`.

## Start it

1. Install Node.js 20 or newer on the Windows PC.
2. Download this repository and open PowerShell in `apps/desktop`.
3. Run `npm start`.
4. Keep the terminal open. It prints a one-use six-digit pairing code and local network addresses.

The phone and PC must be on the same trusted private Wi-Fi network. The companion currently exposes an HTTP endpoint on port 8765. **Do not port-forward it, expose it to the internet, or use it on public/untrusted Wi-Fi.** The one-time PIN and session token are an initial pairing safeguard, not a replacement for encrypted transport. A later production pairing flow should add TLS and device revocation before broad release.

## Current integration status

The Windows companion service and its automated API/security tests are the first implementation step. The NepGPT Android app does not yet have the pairing screen or command transport wired to this service; this branch must not be described as ready for end-user PC control until that app integration is completed and tested.

PS4 is separate: Sony's Remote Play can stream and let a player use a supported controller, but it does not expose a general public API for NepGPT to send arbitrary PS4 commands. This companion does not bypass PlayStation account, console, or game security.
