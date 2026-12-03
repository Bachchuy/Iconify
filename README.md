# Iconify

Hybrid character transformation platform — local live AR and explicit post-capture AI Cosplay.

## Local development (Windows / Node 24)

Use the existing Bun lockfile; no competing npm lockfile is required.

```sh
npm exec --yes --package=bun -- bun install --frozen-lockfile
npm run lint
npm test
npm run build
npm run dev
```

Copy .env.example to .env.local if authorized Gemini generation is needed; never commit real keys. Live AR should not require paid AI credentials. Firebase config and existing security rules remain in place. See [engineering handbook](docs/README.md), [roadmap](docs/ROADMAP.md), and [progress](docs/PROGRESS.md). Native V2 is opt-in pending physical QA. Lab diagnostics do not certify live FPS.
