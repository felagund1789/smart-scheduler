import { en, type MessageKey } from "./en";
import { el } from "./el";

export const dictionaries = { en, el };
export type Locale = keyof typeof dictionaries;
export type AppMessage = { key: MessageKey; params?: Record<string, string | number> };

export function translate(locale: Locale, key: MessageKey, params: AppMessage["params"] = {}) {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match);
}

export class MessageError extends Error {
  constructor(public readonly detail: AppMessage) {
    super(translate("en", detail.key, detail.params));
  }
}
