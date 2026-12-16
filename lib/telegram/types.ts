/**
 * The parts of the Telegram Bot API (https://core.telegram.org/bots/api) the bot uses.
 * Only the fields we read; everything else Telegram sends is ignored.
 */
export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

export interface TgChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
}

export interface TgPhotoSize {
  file_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TgDocument {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  date: number;
  text?: string;
  caption?: string;
  photo?: TgPhotoSize[];
  document?: TgDocument;
  /** Set on forwarded messages (Bot API 7.0+). Its text or caption is in text/caption. */
  forward_origin?: { type: string };
  // Kinds we can't read; any other key is treated the same way.
  voice?: unknown;
  audio?: unknown;
  video?: unknown;
  video_note?: unknown;
  sticker?: unknown;
  animation?: unknown;
  location?: unknown;
  contact?: unknown;
  poll?: unknown;
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

export interface TgFile {
  file_id: string;
  file_size?: number;
  file_path?: string;
}
