# RTINGS Compare

A zero-dependency local web app for looking up two products by model number, name, or RTINGS product ID and viewing a side-by-side comparison.

## Requirements

- Node.js 20+ (built-in `fetch`, `node:http`, `node:test`)

## Usage

```powershell
node server.mjs
```

Open <http://localhost:3000>, enter two model numbers (e.g. `OLED65C6PUA` and `LG B6 OLED`), or click one of the example chips.

### Optional Environment Variables

- `PORT` — server port (defaults to `3000`).
- `RTINGS_COOKIE` — optional RTINGS session `Cookie` header forwarded on upstream requests if you want to view locked numeric metrics using your own session. You can also paste it into the in-app **Settings** panel (stored only in browser `localStorage`).

## Tests

```powershell
node --test
```
