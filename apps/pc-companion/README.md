# NepGPT Windows Companion

A small, dependency-free Windows 10/11 helper that receives a limited set of commands from NepGPT over your **local Wi-Fi/LAN**.

## Requirements

- Windows 10 or Windows 11
- Node.js 20 or newer
- Phone and PC connected to the same trusted Wi-Fi/LAN

## Start

Open PowerShell in this folder and run:

```powershell
npm start
```

The companion prints the PC's local IP address and a random pairing token. Keep the token private. Enter the address and token in NepGPT's PC connection settings (mobile pairing UI is being added separately). Keep this terminal open while using PC control. Press Ctrl+C to stop it.

If Windows Firewall asks, allow Node.js on **Private networks only**. Do not expose this port to the public internet or configure router port forwarding.

## Supported actions in this first version

- Open allowlisted apps: Notepad, Calculator, File Explorer, Paint, Chrome, Edge, VS Code, Windows Terminal
- Media keys: play/pause, next, previous, volume up/down, mute
- Lock the PC

The companion does not accept arbitrary shell commands, file deletion, purchases, shutdown, remote login, or unattended screen access. Every request requires the pairing token and a private-network connection.

## Free automated tests

```powershell
npm test
```

No API key, cloud service, paid model, or third-party Node dependency is required.
