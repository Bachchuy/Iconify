# AI image providers

Cloudflare FLUX.2 Klein 4B is the default; Gemini is an explicit alternative. No automatic fallback to paid services. Pollinations is deferred until its image-edit API and account limits are verified.

## Setup
In https://dash.cloudflare.com/ open Workers AI > Use REST API. Create a Workers AI API Token and copy the Account ID. Add to local .env:
```env
ICONIFY_AI_PROVIDER=cloudflare
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_token
```
Restart npm run dev. The /api/health endpoint exposes configured status, never credentials. Existing Gemini key and guest settings are preserved. The AI Studio and AI Enhance share an explicit provider picker. Credentials remain server-side.

Cloudflare documentation: https://developers.cloudflare.com/workers-ai/get-started/rest-api/ and https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/
Reference images are resized to <=504 pixels preserving aspect ratio. Binary multipart input_image_0 contains the original; optional input_image_1 is the AR guide. Output dimensions use source aspect ratio (bounded 256–1024). Actual visual identity preservation needs human evaluation.

Quota (app default 10/day) and rate limits remain; provider limits/charges are separate. Use Cloudflare Workers Free plan if testing without paid usage. Provider errors distinguish quota, permissions, authentication, billing and upstream failures.

Validation: lint, 70 tests and build passed. Cloudflare network generation requires credentials; tests mock the upstream provider, not proof of real image generation or free-plan entitlement.
