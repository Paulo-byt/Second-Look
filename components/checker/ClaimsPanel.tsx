import { useId, type ReactNode } from "react";
import type { Claims } from "@/lib/extract/types";
import { cx } from "@/lib/cx";
import { displayRawLink } from "@/lib/net/url";
import {
  ACTION_LABEL,
  CHANNEL_LABEL,
  CLAIM_KIND_LABEL,
  countryName,
  formatAmount,
  languageName,
  PATTERN_LABEL,
  RISKY_ACTIONS,
  SENDER_LABEL,
} from "@/lib/labels";
import { Card, StatusDot, Tag } from "@/components/ui";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 border-b border-hairline py-4 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="pt-0.5 font-mono text-label uppercase text-subtle">{label}</dt>
      <dd className="min-w-0 text-base text-text-2">{children}</dd>
    </div>
  );
}

const None = ({ children = "None found" }: { children?: ReactNode }) => <span className="text-muted">{children}</span>;
const NeedsAi = () => <None>Needs the AI</None>;

function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("font-mono text-detail text-text wrap-anywhere", className)}>{children}</span>;
}

/** "What this message claims": everything read from the message, before any checks. */
export function ClaimsPanel({ claims, aiOk, className, style }: { claims: Claims; aiOk: boolean; className?: string; style?: React.CSSProperties }) {
  const headingId = useId();
  const sender = claims.claimedSender;
  const country = countryName(sender.countryHint);
  const language = languageName(claims.language);

  return (
    <Card as="section" aria-labelledby={headingId} className={cx("p-5 sm:p-7", className)} style={style}>
      <h2 id={headingId} className="text-[1.375rem] font-semibold tracking-heading">
        What this message claims
      </h2>
      <p className="mt-2 text-base text-muted">Read from the message. The evidence below checks it.</p>

      <dl className="mt-6">
        <Row label="Says it's from">
          {aiOk ? (
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="text-text">{sender.name ?? "No name given"}</span>
              <Tag>{SENDER_LABEL[sender.type]}</Tag>
              {country && <span className="text-muted">{country}</span>}
            </span>
          ) : (
            <NeedsAi />
          )}
        </Row>

        <Row label="What it's about">{claims.claimKind ? CLAIM_KIND_LABEL[claims.claimKind] : <NeedsAi />}</Row>

        <Row label="Asks you to">
          {!aiOk ? (
            <NeedsAi />
          ) : claims.requestedActions.length ? (
            <span className="flex flex-wrap gap-2">
              {claims.requestedActions.map((a) => (
                <Tag key={a} tone={RISKY_ACTIONS.has(a) ? "amber" : "neutral"} className="normal-case tracking-normal text-[0.8125rem]">
                  {ACTION_LABEL[a]}
                </Tag>
              ))}
            </span>
          ) : (
            <None>Nothing</None>
          )}
        </Row>

        <Row label="Links">
          {claims.links.length ? (
            <ul className="space-y-2">
              {claims.links.map((l) => (
                <li key={l.raw} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {/* Plain text on purpose: never a clickable link (rule a). Tracking parameters removed. */}
                  <Mono>{displayRawLink(l.raw)}</Mono>
                  {l.obfuscated && (
                    <span className="flex items-center gap-2 text-[0.875rem] text-muted">
                      <Tag tone="amber">Disguised</Tag>
                      <span>
                        really <Mono className="text-text-2">{l.host}</Mono>
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Row>

        <Row label="Phone numbers">
          {claims.phoneNumbers.length ? (
            <ul className="space-y-2">
              {claims.phoneNumbers.map((p) => (
                <li key={p.raw} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <Mono>{p.raw}</Mono>
                  <span className="text-[0.875rem] text-muted">
                    {[p.e164 && p.e164 !== p.raw ? p.e164 : null, countryName(p.country), p.valid ? null : "not a working number range"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Row>

        {claims.ussdCodes.length > 0 && (
          <Row label="Codes to dial">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {claims.ussdCodes.map((u) => (
                <li key={u.code}>
                  <Mono>{u.code}</Mono>
                </li>
              ))}
            </ul>
          </Row>
        )}

        {claims.emails.length > 0 && (
          <Row label="Emails">
            <ul className="space-y-2">
              {claims.emails.map((e) => (
                <li key={e.address}>
                  <Mono>{e.raw}</Mono>
                </li>
              ))}
            </ul>
          </Row>
        )}

        <Row label="Amounts">
          {claims.amounts.length ? (
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {claims.amounts.map((a) => {
                const formatted = formatAmount(a.currency, a.value);
                return (
                  <li key={a.raw} className="flex items-baseline gap-2">
                    <Mono>{a.raw}</Mono>
                    {formatted && formatted.replace(/\s/g, "") !== a.raw.replace(/\s/g, "") && (
                      <span className="text-[0.875rem] text-muted">{formatted}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <None />
          )}
        </Row>

        <Row label="Warning signs">
          {!aiOk ? (
            <NeedsAi />
          ) : claims.patterns.length ? (
            <ul className="space-y-2.5">
              {claims.patterns.map((p) => (
                <li key={`${p.type}-${p.quote}`} className="flex gap-3">
                  <StatusDot status="amber" className="mt-[7px] size-2 ring-2" />
                  <span className="min-w-0">
                    <span className="text-text">{PATTERN_LABEL[p.type]}</span>
                    <span className="text-muted"> · </span>
                    <span className="font-mono text-detail text-text-2 wrap-anywhere">“{p.quote}”</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <None>None in the wording</None>
          )}
        </Row>

        <Row label="Language">{language ?? <NeedsAi />}</Row>
        <Row label="Looks like">{aiOk ? CHANNEL_LABEL[claims.channelGuess] : <NeedsAi />}</Row>
      </dl>
    </Card>
  );
}
