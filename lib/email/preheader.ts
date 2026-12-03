/**
 * The preview text an inbox shows next to the subject ("preheader").
 *
 * Without one, Gmail and the rest show the first text of the email — the
 * header band ("Vessie Nay Healthy & Confident Холистичен диетолог …"), the
 * same line on every email.
 *
 * It is kept inside the body html as one hidden marker block, so it travels
 * wherever the body goes — saved drafts, copy/paste, resend to non-openers,
 * test emails — with no column of its own. `composeBrandedEmail` lifts it out
 * and renders it as the very first text after `<body>`. Merge tags such as
 * {{first_name}} inside it are filled like the rest of the body.
 */

const PREHEADER_RE = /<div data-hc="preheader"[^>]*>([\s\S]*?)<\/div>\s*/i;

/** Hidden everywhere: web clients, Outlook (mso-hide) and dark mode. */
export const PREHEADER_HIDDEN_STYLE =
  "display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:transparent;opacity:0";

/** Most inboxes show roughly this many characters of preview text. */
export const PREHEADER_SUGGESTED_MAX = 90;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** The preview text (plain, unescaped) and the body without its marker. */
export function splitPreheader(html: string): { preheader: string; body: string } {
  const match = html.match(PREHEADER_RE);
  if (!match) return { preheader: "", body: html };
  return {
    preheader: unescapeHtml(match[1]).trim(),
    body: html.replace(PREHEADER_RE, ""),
  };
}

/**
 * `body` with `text` as its preview text. Any earlier marker is replaced; an
 * empty text leaves the body without one. The blank line after the marker
 * keeps it a chunk of its own for `normalizeEmailBodyHtml`.
 */
export function withPreheader(body: string, text: string): string {
  const clean = splitPreheader(body).body;
  const value = text.replace(/\s+/g, " ").trim();
  if (!value) return clean;
  return `<div data-hc="preheader" style="${PREHEADER_HIDDEN_STYLE}">${escapeHtml(value)}</div>\n\n${clean}`;
}

/**
 * The hidden block placed right after `<body>`. The trailing run of invisible
 * characters fills the rest of the preview, so the header text that follows
 * does not show up after a short preheader.
 */
export function renderPreheader(text: string): string {
  const value = text.trim();
  if (!value) return "";
  const filler = "&#847;&zwnj;&nbsp;".repeat(90);
  return `<div style="${PREHEADER_HIDDEN_STYLE}">${escapeHtml(value)}${filler}</div>`;
}
