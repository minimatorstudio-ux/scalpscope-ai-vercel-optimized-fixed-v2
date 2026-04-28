"use client";

import { ChangeEvent, DragEvent, useEffect, useMemo, useState } from "react";

type ThemeChoice = "system" | "light" | "dark";

type AnalysisResult = {
  action: "BUY" | "SHORT" | "NO_TRADE";
  confidence: number;
  marketBias: string;
  entryPlan: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  riskReward: string;
  timeframeUsed: string;
  scalpValidity: string;
  keyLevels: string[];
  analysis: string[];
  invalidation: string;
  riskNotes: string[];
  screenshotQuality: "clear" | "acceptable" | "poor";
  error?: string;
};

const checklist = [
  "Upload a clean 1m or 5m chart screenshot",
  "Keep candles, price scale, and recent structure visible",
  "Avoid news spikes, huge wicks, and dead-volume charts",
  "Use NO_TRADE when the setup is not obvious",
  "Treat output as decision-support, not guaranteed profit"
];

function applyTheme(choice: ThemeChoice) {
  if (typeof window === "undefined") return;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = choice === "system" ? (prefersDark ? "dark" : "light") : choice;
  document.documentElement.setAttribute("data-theme", resolved);
  document.documentElement.setAttribute("data-theme-choice", choice);
  localStorage.setItem("scalpscope-theme", choice);
}

function compressImage(file: File, maxDimension = 1800, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Could not process image. Try a PNG or JPG screenshot."));
          return;
        }

        context.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Could not read image. Try a PNG or JPG screenshot."));
      img.src = String(reader.result);
    };

    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export default function Home() {
  const [theme, setTheme] = useState<ThemeChoice>("system");
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [symbol, setSymbol] = useState<string>("ETHUSDT");
  const [market, setMarket] = useState<string>("Crypto");
  const [timeframe, setTimeframe] = useState<string>("1m");
  const [threshold, setThreshold] = useState<number>(70);
  const [riskStyle, setRiskStyle] = useState<string>("Conservative");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string>("");
  const [imageInfo, setImageInfo] = useState<string>("");

  useEffect(() => {
    const savedTheme = (localStorage.getItem("scalpscope-theme") as ThemeChoice | null) || "system";
    setTheme(savedTheme);
    applyTheme(savedTheme);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const current = (localStorage.getItem("scalpscope-theme") as ThemeChoice | null) || "system";
      if (current === "system") applyTheme("system");
    };

    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function changeTheme(nextTheme: ThemeChoice) {
    setTheme(nextTheme);
    applyTheme(nextTheme);
  }

  const actionClass = useMemo(() => {
    if (!result) return "neutral";
    if (result.action === "BUY") return "buy";
    if (result.action === "SHORT") return "short";
    return "neutral";
  }, [result]);

  async function handleFile(file?: File) {
    if (!file) return;
    setError("");
    setResult(null);
    setImageInfo("");

    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file only.");
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      setError("Image is too large. Please use a screenshot under 12 MB.");
      return;
    }

    try {
      const compressed = await compressImage(file);
      setImageDataUrl(compressed);
      setFileName(file.name);
      setImageInfo(`Compressed for Vercel upload: ${(compressed.length / 1024 / 1024).toFixed(2)} MB payload`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    }
  }

  async function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    await handleFile(event.target.files?.[0]);
  }

  async function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    await handleFile(event.dataTransfer.files?.[0]);
  }

  async function analyze() {
    if (!imageDataUrl) {
      setError("Upload a chart screenshot first.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl,
          symbol,
          market,
          timeframe,
          threshold,
          riskStyle
        })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Analysis failed.");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setImageDataUrl("");
    setFileName("");
    setImageInfo("");
    setResult(null);
    setError("");
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <span className="logo-mark">S</span>
          <div>
            <strong>ScalpScope AI</strong>
            <small>Chart screenshot scalp assistant</small>
          </div>
        </div>

        <div className="theme-switch" aria-label="Theme selector">
          {(["system", "light", "dark"] as ThemeChoice[]).map((item) => (
            <button
              key={item}
              type="button"
              className={theme === item ? "active" : ""}
              onClick={() => changeTheme(item)}
              aria-pressed={theme === item}
            >
              {item === "system" ? "System" : item === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">AI Screenshot Scalping Assistant</p>
          <h1>Upload a chart. Get a strict scalp plan.</h1>
          <p className="hero-copy">
            The app checks visible trend, structure, momentum, support/resistance, entry logic,
            stop loss, take profit zones, invalidation, and screenshot quality. Weak setup? It returns NO TRADE.
          </p>
        </div>
        <div className="status-card">
          <span className="pulse" />
          <div>
            <strong>Strict Mode Active</strong>
            <p>Default signal threshold: {threshold}% confidence</p>
          </div>
        </div>
      </section>

      <section className="grid">
        <div className="panel uploader-panel">
          <div className="panel-header">
            <div>
              <p className="section-kicker">Step 1</p>
              <h2>Upload chart screenshot</h2>
            </div>
            {fileName ? <button className="ghost-btn" onClick={reset}>Reset</button> : null}
          </div>

          <label
            className={`dropzone ${imageDataUrl ? "has-image" : ""}`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
          >
            {imageDataUrl ? (
              <img src={imageDataUrl} alt="Uploaded chart screenshot" />
            ) : (
              <div className="drop-content">
                <div className="upload-icon">↥</div>
                <strong>Drop your 1m chart screenshot here</strong>
                <span>or click to upload PNG/JPG/WebP</span>
              </div>
            )}
            <input type="file" accept="image/*" onChange={onInputChange} />
          </label>

          {fileName ? <p className="file-name">Uploaded: {fileName}</p> : null}
          {imageInfo ? <p className="file-name">{imageInfo}</p> : null}
        </div>

        <div className="panel controls-panel">
          <p className="section-kicker">Step 2</p>
          <h2>Analysis settings</h2>

          <div className="form-grid">
            <label>
              Market
              <select value={market} onChange={(e) => setMarket(e.target.value)}>
                <option>Crypto</option>
                <option>Forex</option>
                <option>Gold / Commodities</option>
                <option>Stocks</option>
                <option>Indices</option>
              </select>
            </label>

            <label>
              Symbol / Pair
              <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="ETHUSDT" />
            </label>

            <label>
              Timeframe
              <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
                <option>1m</option>
                <option>3m</option>
                <option>5m</option>
                <option>15m</option>
              </select>
            </label>

            <label>
              Risk Style
              <select value={riskStyle} onChange={(e) => setRiskStyle(e.target.value)}>
                <option>Conservative</option>
                <option>Balanced</option>
                <option>Aggressive</option>
              </select>
            </label>
          </div>

          <label className="range-label">
            Minimum Confidence: <strong>{threshold}%</strong>
            <input
              type="range"
              min="50"
              max="90"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </label>

          <button className="analyze-btn" onClick={analyze} disabled={loading}>
            {loading ? "Analyzing Screenshot..." : "Analyze Quick Scalp"}
          </button>

          {error ? <div className="error-box">{error}</div> : null}

          <div className="mini-checklist">
            {checklist.map((item) => (
              <div key={item}><span>✓</span>{item}</div>
            ))}
          </div>
        </div>
      </section>

      <section className="panel result-panel">
        <div className="panel-header">
          <div>
            <p className="section-kicker">Step 3</p>
            <h2>Scalp result</h2>
          </div>
          {result ? <span className={`badge ${actionClass}`}>{result.action}</span> : null}
        </div>

        {!result ? (
          <div className="empty-result">
            Upload a screenshot and run analysis to get your trade plan.
          </div>
        ) : (
          <div className="result-grid">
            <div className={`decision-card ${actionClass}`}>
              <p>Decision</p>
              <h3>{result.action}</h3>
              <div className="confidence-bar">
                <span style={{ width: `${result.confidence}%` }} />
              </div>
              <strong>{result.confidence}% confidence</strong>
              <small>Screenshot quality: {result.screenshotQuality}</small>
              <small>Timeframe checked: {result.timeframeUsed}</small>
            </div>

            <div className="trade-plan">
              <div>
                <span>Market Bias</span>
                <strong>{result.marketBias}</strong>
              </div>
              <div>
                <span>Entry Plan</span>
                <strong>{result.entryPlan}</strong>
              </div>
              <div>
                <span>Stop Loss</span>
                <strong>{result.stopLoss}</strong>
              </div>
              <div>
                <span>Take Profit 1</span>
                <strong>{result.takeProfit1}</strong>
              </div>
              <div>
                <span>Take Profit 2</span>
                <strong>{result.takeProfit2}</strong>
              </div>
              <div>
                <span>Risk / Reward</span>
                <strong>{result.riskReward}</strong>
              </div>
            </div>

            <div className="detail-card">
              <h3>Why this result?</h3>
              <ul>
                {(result.analysis || []).map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>

            <div className="detail-card">
              <h3>Key levels</h3>
              <ul>
                {(result.keyLevels || []).map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>

            <div className="detail-card wide">
              <h3>Invalidation & risk notes</h3>
              <p><strong>Scalp validity:</strong> {result.scalpValidity}</p>
              <p><strong>Invalidation:</strong> {result.invalidation}</p>
              <ul>
                {(result.riskNotes || []).map((item, index) => <li key={index}>{item}</li>)}
              </ul>
              <p className="disclaimer">
                Educational analysis only. This does not guarantee profit. Always verify on live candles,
                spread, liquidity, and your own risk management before taking any trade.
              </p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
