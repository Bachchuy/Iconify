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

## Native AR research flags

After npm run dev, open http://localhost:3000/?renderer=v2 for Native V2 with the Classic CPU Worker, or append &tracking=main for the baseline. &pose=matrix enables the experimental canonical rotation; &smooth=euro enables One Euro center/scale smoothing. Legacy remains default. For a no-camera browser smoke test, stop the dev server, run npm run build then npm run test:worker-browser (Chrome/Edge required; optionally ICONIFY_BROWSER points to executable). No physical webcam approval implied. See docs/RESEARCH_INTEGRATION_PLAN.md.
