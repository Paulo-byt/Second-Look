"use client";

import { Check, Download, Link2, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { TOKEN_COLORS } from "@/lib/design-tokens";
import { PUBLIC_SITE_URL } from "@/lib/site";
import type { ShareCardContent } from "@/lib/share/card";
import { Button, Card } from "@/components/ui";

const W = 1080;
const H = 1350;
const c = TOKEN_COLORS;

function fontVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Wraps text to a width; returns the lines. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Draws the share image (1080×1350) in the design system. It draws only the fields of
 * ShareCardContent, which never include message text, names or numbers.
 */
async function drawCard(card: ShareCardContent): Promise<Blob | null> {
  await document.fonts.ready;
  const sans = fontVar("--font-geist", "system-ui");
  const mono = fontVar("--font-geist-mono", "ui-monospace");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const tone = card.tone === "red" ? c["red-text"] : card.tone === "amber" ? c.amber : c.text;
  const edge = card.tone === "red" ? c["red-edge"] : card.tone === "amber" ? c["amber-edge"] : c["border-strong"];
  const pad = 96;
  const inner = W - pad * 2;

  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  // Card panel with a hairline edge in the verdict's colour.
  ctx.fillStyle = c.surface;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 48, W - 96, H - 96, 30);
  ctx.fill();
  ctx.stroke();

  // Logo mark + name.
  const lx = pad + 20;
  const ly = 150;
  ctx.strokeStyle = c.text;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(lx, ly, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lx, ly, 10.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = c.red;
  ctx.beginPath();
  ctx.arc(lx, ly, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c.text;
  ctx.font = `600 38px ${sans}`;
  ctx.textBaseline = "middle";
  ctx.fillText("Second Look", lx + 40, ly + 1);

  let y = 300;
  ctx.textBaseline = "alphabetic";
  const label = (caption: string) => {
    ctx.fillStyle = c.subtle;
    ctx.font = `500 26px ${mono}`;
    ctx.letterSpacing = "3px";
    ctx.fillText(caption, pad, y);
    ctx.letterSpacing = "0px";
  };

  label(card.tone === "neutral" ? "CHECKED A MESSAGE" : "A WARNING, PASSED ON");
  y += 120;
  ctx.fillStyle = tone;
  ctx.font = `600 ${card.verdictLabel.length > 14 ? 84 : 124}px ${sans}`;
  ctx.letterSpacing = "-4px";
  for (const l of wrap(ctx, card.verdictLabel, inner)) {
    ctx.fillText(l, pad, y);
    y += card.verdictLabel.length > 14 ? 92 : 128;
  }
  ctx.letterSpacing = "0px";
  if (card.scamType) {
    y += 10;
    ctx.fillStyle = c.text;
    ctx.font = `500 50px ${sans}`;
    for (const l of wrap(ctx, card.scamType, inner)) {
      ctx.fillText(l, pad, y);
      y += 62;
    }
  }

  y += 36;
  ctx.strokeStyle = c.hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  y += 80;

  if (card.topFlag) {
    label("TOP RED FLAG");
    y += 64;
    ctx.fillStyle = c["text-2"];
    ctx.font = `500 46px ${sans}`;
    for (const l of wrap(ctx, card.topFlag, inner).slice(0, 3)) {
      ctx.fillText(l, pad, y);
      y += 60;
    }
    y += 44;
  }
  if (card.domain) {
    label("LINK IN THE MESSAGE");
    y += 62;
    ctx.fillStyle = c["text-2"];
    ctx.font = `500 40px ${mono}`;
    for (const l of wrap(ctx, card.domain.replace(/\[\.\]/g, "[.] "), inner).slice(0, 2)) {
      ctx.fillText(l.replace(/\[\.\] /g, "[.]"), pad, y);
      y += 52;
    }
  }

  // Footer.
  ctx.fillStyle = c.muted;
  ctx.font = `400 32px ${sans}`;
  ctx.fillText("Got one too? Check it free at", pad, H - 220);
  ctx.fillStyle = c.text;
  ctx.font = `600 40px ${sans}`;
  ctx.fillText(card.site, pad, H - 168);
  ctx.fillStyle = c.subtle;
  ctx.font = `400 26px ${mono}`;
  ctx.fillText("No checker catches every scam.", pad, H - 112);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * "Warn someone": a share image with the verdict, the scam type, the top red flag in plain
 * words and the link's domain (defanged). No message text, names or numbers; nothing stored or
 * uploaded. Web Share on phones; download + copy link elsewhere.
 */
export function WarnSomeone({ card }: { card: ShareCardContent }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    let live = true;
    void drawCard(card).then((b) => {
      if (!live || !b) return;
      url = URL.createObjectURL(b);
      setBlob(b);
      setPreview(url);
      const file = new File([b], "second-look-warning.png", { type: "image/png" });
      setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }) && window.matchMedia("(pointer: coarse)").matches);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card]);

  const text = card.scamType ? `${card.verdictLabel}: ${card.scamType}. Check yours at ${PUBLIC_SITE_URL}` : `Check a suspicious message at ${PUBLIC_SITE_URL}`;

  async function share() {
    if (!blob) return;
    const file = new File([blob], "second-look-warning.png", { type: "image/png" });
    try {
      await navigator.share({ files: [file], title: "Second Look", text });
    } catch {
      /* cancelled */
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(PUBLIC_SITE_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the link is shown on the image */
    }
  }

  return (
    <Card as="section" aria-labelledby="warn-heading" className="animate-rise p-5 sm:p-7">
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-center sm:gap-8 lg:grid-cols-[minmax(0,1fr)_16.25rem]">
        <div>
          <h2 id="warn-heading" className="text-[1.375rem] font-semibold tracking-heading">
            Warn someone
          </h2>
          <p className="mt-2 text-base text-muted">
            A share image with the verdict{card.scamType ? ", the scam type" : ""}
            {card.topFlag ? " and the top red flag" : ""}. No message text, names or numbers, and nothing is uploaded.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {canShare ? (
              <Button onClick={share} disabled={!blob}>
                <Share2 aria-hidden className="size-4.5" />
                Share image
              </Button>
            ) : (
              <a
                href={preview ?? undefined}
                download="second-look-warning.png"
                aria-disabled={!preview}
                className="inline-flex min-h-11 items-center gap-2 rounded-button bg-text px-4 text-base font-medium text-bg transition-colors duration-150 hover:bg-text-2 aria-disabled:pointer-events-none aria-disabled:opacity-50"
              >
                <Download aria-hidden className="size-4.5" />
                Download image
              </a>
            )}
            <Button variant="secondary" onClick={copyLink}>
              {copied ? <Check aria-hidden className="size-4.5" /> : <Link2 aria-hidden className="size-4.5" />}
              {copied ? "Link copied" : "Copy link"}
            </Button>
          </div>
          <p role="status" className="sr-only">
            {copied ? "Link copied" : ""}
          </p>
        </div>
        {/* The image at its real 4:5 proportions, large enough to read (260px wide on desktop). */}
        <div className="mx-auto aspect-[4/5] w-full max-w-[16.25rem] overflow-hidden rounded-control border border-border bg-bg sm:mx-0 sm:max-w-none">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
            <img src={preview} alt="Preview of the share image" width={260} height={325} className="size-full object-cover" />
          )}
        </div>
      </div>
    </Card>
  );
}
