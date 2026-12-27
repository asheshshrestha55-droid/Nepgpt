# NepGPT Windows Companion (experimental)

This lightweight Windows 10/11 companion lets the NepGPT Android app send a small, allowlisted set of commands to your PC over a trusted local Wi-Fi network. It uses Node.js built-ins and has no paid API or cloud dependency.

## Requirements

- Windows 10/11
- Node.js 20 or newer
- Phone and PC on the same trusted private Wi-Fi/LAN

## Start it

1. Install Node.js 20 or newer on your PC.
2. Download the NepGPT repository and open PowerShell in `apps/desktop`.
3. Run `npm start`.
4. Keep the PowerShell window open. It prints the PC's local address and a one-use six-digit pairing code.
5. In NepGPT Android, open the sidebar, choose **Connect Windows PC**, enter the address and PIN, and pair.

The phone stores the session token in Android SecureStore. Restarting the companion creates a new PIN and invalidates the previous session. The phone and PC must remain on the same trusted private network.

## Supported PC commands

- Open Calculator, Notepad, File Explorer, Edge, Chrome, Windows Settings, or the default browser
- Increase/decrease/mute system volume
- Play/pause, next track, previous track
- Lock the PC

Example voice commands include “open Chrome on my PC”, “volume up on my PC”, “pause music on my PC”, and “lock my PC”. The parser also includes initial Nepali, Hindi, and Japanese patterns; recognition depends on the installed device speech language packs.

## Security limits

The companion uses a one-time PIN, bearer-token authentication, request limits, and a strict allowlist. It does not accept arbitrary shell commands, delete files, access credentials, shut down the PC, or provide remote desktop.

**Important:** the current local companion uses HTTP, not TLS. Use it only on a trusted home network. Do not use public Wi-Fi, configure router port forwarding, or expose port 8765 to the internet. TLS and device revocation are needed before broad public release. Stop the companion with Ctrl+C when finished.

## Free automated tests

Run `npm test` in this folder. GitHub Actions also runs the companion API tests. No API keys, paid credits, or third-party Node dependencies are required.
