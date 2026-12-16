import { brand } from "@/lib/brand";
import { ACCEPTED_IMAGE_TYPES, IMAGE_MAX_SIDE, MAX_IMAGE_BYTES, MAX_TEXT_CHARS } from "@/lib/check/limits";
import type { CheckEvent, CheckResponse } from "@/lib/check/types";
import type { ExtractInput } from "@/lib/extract";
import { CHECK_LIMIT, waitText, type RateLimiter } from "@/lib/rate-limit";
import { TelegramError, type TelegramApi } from "./api";
import { escapeHtml, formatResult } from "./format";
import type { TgFile, TgMessage, TgPhotoSize, TgUpdate } from "./types";

/**
 * One Telegram update, end to end. The same handler serves the production webhook
 * (app/api/telegram) and local long polling (npm run bot:dev).
 *
 * Private chats only. Text, forwarded messages (their text or caption), photos and image files
 * go through the same check as the web. The reply starts as "Checking…", is edited at most
 * twice with progress, then once with the result. Nothing about the message is stored or
 * logged (rule d); the only state is a short list of recent update ids and the rate limiter's
 * hashed counters.
 */
export interface BotDeps {
  api: TelegramApi;
  /** Runs one check; emits progress events. */
  check: (input: ExtractInput, emit: (event: CheckEvent) => void) => Promise<CheckResponse>;
  limiter: RateLimiter;
  seen: RecentIds;
  siteUrl: string;
  /** Minimum gap between edits of one message (Telegram allows about one a second per chat). */
  minEditGapMs?: number;
  /** Progress edits before the final one. */
  maxProgressEdits?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Remembers recent update ids, so a redelivered update isn't checked twice. Bounded. */
export interface RecentIds {
  seenBefore(id: number): boolean;
}

export function recentIds(max = 2000): RecentIds {
  const ids = new Set<number>();
  return {
    seenBefore(id) {
      if (ids.has(id)) return true;
      ids.add(id);
      if (ids.size > max) ids.delete(ids.values().next().value!);
      return false;
    },
  };
}

const NO_PREVIEW = { is_disabled: true };

export const TEXT = {
  checking: "Checking…",
  intro: (site: string) =>
    [
      `<b>${escapeHtml(brand.name)}</b> checks suspicious messages for you.`,
      "",
      "Forward or paste any suspicious message, or send a screenshot of it. An AI agent checks what it claims against real sources and shows you the evidence, with what to do next.",
      "",
      "We don't store your messages.",
      "",
      `On the web: ${escapeHtml(site)}`,
    ].join("\n"),
  limits: [
    "<b>Limits</b>",
    `· Text up to ${MAX_TEXT_CHARS.toLocaleString("en")} characters. Screenshots as photos, or image files up to 4 MB.`,
    `· ${CHECK_LIMIT.limit} checks per person every ${CHECK_LIMIT.windowMs / 60_000} minutes: the free AI behind it is shared.`,
    "· Private chats only.",
    "· No checker catches every scam. Read the evidence, and contact organisations through a number or website you already trust.",
  ].join("\n"),
  unsupported: (what: string | null) =>
    `${what ? `${what} ` : ""}I can read text and screenshots. Paste or forward the message's text, or send a screenshot of it.`,
  tooLong: `That message is too long to check. The limit is ${MAX_TEXT_CHARS.toLocaleString("en")} characters.`,
  imageTooBig: "That image is over 4 MB. Send it as a photo instead (Telegram makes it smaller), or paste the text.",
  noDownload: "I couldn't download that screenshot. Try sending it again, or paste the message's text.",
  failed: "Something went wrong checking that message. Please try again in a minute.",
  limited: (wait: number) =>
    `You've run ${CHECK_LIMIT.limit} checks in the last ${CHECK_LIMIT.windowMs / 60_000} minutes. You can check another in ${waitText(wait)}. The free AI behind ${escapeHtml(brand.name)} is shared by everyone, so each person gets a few checks at a time.`,
};

const UNSUPPORTED_KIND: Array<[keyof TgMessage, string]> = [
  ["voice", "I can't listen to voice notes yet."],
  ["audio", "I can't listen to audio yet."],
  ["video_note", "I can't watch videos yet."],
  ["video", "I can't watch videos yet."],
  ["animation", "I can't read GIFs."],
  ["sticker", "Stickers can't be checked."],
  ["location", "Locations can't be checked."],
  ["contact", "Contacts can't be checked."],
  ["poll", "Polls can't be checked."],
];

type ImagePick = { fileId: string; mimeType: string } | { error: string } | null;

/** The photo size to download: the largest that fits our limits, else the smallest. */
export function pickPhoto(sizes: TgPhotoSize[]): TgPhotoSize | null {
  if (!sizes.length) return null;
  const byArea = [...sizes].sort((a, b) => a.width * a.height - b.width * b.height);
  const fits = byArea.filter((s) => Math.max(s.width, s.height) <= IMAGE_MAX_SIDE && (s.file_size ?? 0) <= MAX_IMAGE_BYTES);
  return fits.at(-1) ?? byArea[0];
}

function pickImage(msg: TgMessage): ImagePick {
  if (msg.photo?.length) {
    const p = pickPhoto(msg.photo);
    return p ? { fileId: p.file_id, mimeType: "image/jpeg" } : null;
  }
  const doc = msg.document;
  if (doc?.mime_type && (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(doc.mime_type)) {
    if ((doc.file_size ?? 0) > MAX_IMAGE_BYTES) return { error: TEXT.imageTooBig };
    return { fileId: doc.file_id, mimeType: doc.mime_type };
  }
  return null;
}

export async function handleUpdate(update: TgUpdate, deps: BotDeps): Promise<void> {
  try {
    await handle(update, deps);
  } catch {
    // Never let one update break the bot. Nothing about the message is logged (rule d).
  }
}

async function handle(update: TgUpdate, deps: BotDeps): Promise<void> {
  if (!update || typeof update.update_id !== "number") return;
  if (deps.seen.seenBefore(update.update_id)) return;
  const { api } = deps;

  if (update.callback_query) {
    await api.call("answerCallbackQuery", { callback_query_id: update.callback_query.id }).catch(() => {});
    return;
  }

  const msg = update.message;
  if (!msg || msg.chat?.type !== "private" || msg.from?.is_bot) return;
  const chatId = msg.chat.id;
  const send = (text: string, extra: Record<string, unknown> = {}) =>
    api.call<TgMessage>("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: NO_PREVIEW,
      reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });

  // Commands: /start and /help (also "/help@BotName"). Any other command gets the help.
  const command = /^\/([a-z_]+)(?:@\w+)?(?:\s|$)/i.exec(msg.text ?? "");
  if (command) {
    const button = deps.siteUrl.startsWith("https://")
      ? { reply_markup: { inline_keyboard: [[{ text: `Open ${brand.name}`, url: deps.siteUrl }]] } }
      : {};
    const body = command[1].toLowerCase() === "start" ? TEXT.intro(deps.siteUrl) : `${TEXT.intro(deps.siteUrl)}\n\n${TEXT.limits}`;
    await send(body, button);
    return;
  }

  const text = (msg.text ?? msg.caption ?? "").trim();
  const image = pickImage(msg);
  if (image && "error" in image) {
    await send(TEXT.imageTooBig);
    return;
  }
  if (!text && !image) {
    const what = UNSUPPORTED_KIND.find(([k]) => msg[k] !== undefined)?.[1] ?? (msg.document ? "I can't read that kind of file." : null);
    await send(TEXT.unsupported(what));
    return;
  }
  if (text.length > MAX_TEXT_CHARS) {
    await send(TEXT.tooLong);
    return;
  }

  const take = deps.limiter.take(`tg:${msg.from?.id ?? chatId}`);
  if (!take.ok) {
    await send(TEXT.limited(take.retryAfterMs));
    return;
  }

  const status = await send(TEXT.checking);
  const progress = createProgress(deps, chatId, status.message_id);

  let imagePart: ExtractInput["image"];
  if (image) {
    try {
      const file = await api.call<TgFile>("getFile", { file_id: image.fileId });
      if (!file.file_path || (file.file_size ?? 0) > MAX_IMAGE_BYTES) throw new Error("unusable file");
      const bytes = await api.download(file.file_path, MAX_IMAGE_BYTES);
      imagePart = { data: Buffer.from(bytes).toString("base64"), mimeType: image.mimeType };
    } catch {
      await progress.final(TEXT.noDownload);
      return;
    }
  }

  let result: CheckResponse;
  try {
    result = await deps.check({ text: text || undefined, image: imagePart }, progress.onEvent);
  } catch {
    await progress.final(TEXT.failed);
    return;
  }
  await progress.final(formatResult(result));
}

/** Progress shown while a check runs, from its events. Fixed strings only. */
export function progressText(event: CheckEvent): string | null {
  switch (event.type) {
    case "stage":
      if (event.stage === "reading") return "Reading the message…";
      if (event.stage === "following_up") return "Following up on where the link really goes…";
      if (event.stage === "explaining") return "Writing up what we found…";
      return null;
    case "plan": {
      if (event.round !== 1) return null;
      const tools = new Set(event.checks.map((c) => c.tool));
      const links = new Set(event.checks.filter((c) => c.tool === "follow_link" || c.tool === "safe_browsing" || c.tool === "lookalike_domain").map((c) => c.target)).size;
      const what: string[] = [];
      if (links) what.push(links === 1 ? "the link" : "the links");
      if (tools.has("phone_check")) what.push("the phone number");
      if (tools.has("ussd_check")) what.push("the code");
      if (tools.has("official_site")) what.push("the official website");
      if (!what.length) return "Checking the wording…";
      const list = what.length === 1 ? what[0] : `${what.slice(0, -1).join(", ")} and ${what.at(-1)}`;
      return `Checking ${list}…`;
    }
    default:
      return null;
  }
}

function createProgress(deps: BotDeps, chatId: number, messageId: number) {
  const gap = deps.minEditGapMs ?? 1100;
  const maxEdits = deps.maxProgressEdits ?? 2;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastEdit = Date.now();
  let edits = 0;
  let shown: string = TEXT.checking;
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<unknown> = Promise.resolve();
  let done = false;

  const edit = (text: string) => {
    lastEdit = Date.now();
    shown = text;
    return deps.api.call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", link_preview_options: NO_PREVIEW });
  };

  const flush = () => {
    timer = undefined;
    if (done || pending === null || edits >= maxEdits) return;
    const next = pending;
    pending = null;
    edits++;
    inflight = edit(next).catch(() => {}); // a skipped progress line is fine
  };

  return {
    onEvent: (event: CheckEvent) => {
      const text = progressText(event);
      if (!text || done || text === shown || edits >= maxEdits) return;
      pending = text;
      const wait = lastEdit + gap - Date.now();
      if (wait <= 0 && !timer) flush();
      else if (!timer) timer = setTimeout(flush, Math.max(0, wait));
    },

    /** The last edit: the result (or an error line). Respects the edit gap and flood waits. */
    final: async (html: string) => {
      done = true;
      clearTimeout(timer);
      await inflight;
      const wait = lastEdit + gap - Date.now();
      if (wait > 0) await sleep(wait);
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await edit(html);
          return;
        } catch (err) {
          const e = err instanceof TelegramError ? err : null;
          if (e?.retryAfter && e.retryAfter <= 10 && attempt === 0) {
            await sleep(e.retryAfter * 1000);
            continue;
          }
          break;
        }
      }
      // Editing failed (message gone, or Telegram refused it): send the result as a new message.
      await deps.api
        .call("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: NO_PREVIEW })
        .catch(() => {});
    },
  };
}
