/** A web address as someone types it, with or without https:// (withScheme() adds it). */
export const WEB_ADDRESS = /^\s*(https?:\/\/)?[^\s/.]+\.[^\s]+\s*$/i;

export function withScheme(typed: string): string {
  const url = typed.trim();
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** The address without https:// and www., for a link with no label. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}
