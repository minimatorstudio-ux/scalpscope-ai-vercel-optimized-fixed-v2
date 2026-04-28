# ScalpScope AI - Gemini Free Version

A Next.js screenshot-based scalp analysis web app. Users upload a chart screenshot and receive a conservative quick scalp result:

- BUY / SHORT / NO_TRADE
- Confidence score
- Entry plan
- Stop loss
- TP1 / TP2
- Risk/reward
- Key levels
- Invalidation notes
- Screenshot quality check
- Dark / Light / System theme selector

## Important

This is educational decision-support software only. It does not guarantee profit, win rate, or trading success. Always verify the setup manually and use proper risk management.

## What changed in this version

- Switched from OpenAI to **Google Gemini**
- Uses **Gemini free-tier friendly models**
- No paid OpenAI key required
- Keeps the same UI and theme switcher
- Still Vercel-ready with `runtime = "nodejs"` and `maxDuration = 30`

## Recommended model

Use this by default:

```bash
GEMINI_MODEL=gemini-2.5-flash-lite
```

If you want slightly stronger quality, try:

```bash
GEMINI_MODEL=gemini-2.5-flash
```

## Local setup

```bash
npm install
cp .env.example .env.local
```

Add your Google AI Studio API key:

```bash
GEMINI_API_KEY=your_google_ai_studio_api_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
```

Run locally:

```bash
npm run dev
```

Open:

```bash
http://localhost:3000
```

## Get your Gemini API key

1. Go to Google AI Studio.
2. Create an API key.
3. Add it as `GEMINI_API_KEY` in your local env or Vercel env.

## Deploy on Vercel

1. Push this folder to GitHub.
2. Go to Vercel > Add New > Project.
3. Import the GitHub repo.
4. Keep framework preset as `Next.js`.
5. Add environment variables:

```bash
GEMINI_API_KEY=your_google_ai_studio_api_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
```

6. Deploy.

## Best screenshot format

Upload a clean chart screenshot with:

- Candlesticks visible
- Timeframe visible
- Price scale visible
- Recent price action visible
- Indicators visible if you use them
- No heavy cropping

## Notes

- The app sends the uploaded screenshot plus your selected market/timeframe context to Gemini.
- If the model returns confidence below your chosen threshold, the app forces the result to `NO_TRADE`.
- If the screenshot is weak or unclear, the model is instructed to return `NO_TRADE`.
