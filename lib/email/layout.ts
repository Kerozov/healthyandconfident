import { siteConfig } from "@/lib/site";
import { renderEmailHeroImage } from "@/lib/email/hero-image";
import { DEFAULT_EMAIL_FOOTER } from "@/lib/email/footer-defaults";
import { renderEmailSignatureAndFooter } from "@/lib/email/footer-html";
import { renderPreheader, splitPreheader } from "@/lib/email/preheader";
import type { EmailFooterConfig, EmailHeaderSize } from "@/lib/supabase/types";

export type EmailCta = {
  label: string;
  href: string;
};

export type ComposeEmailOptions = {
  bodyHtml: string;
  locale?: "bg" | "en";
  cta?: EmailCta | null;
  unsubscribeHref?: string | null;
  footerConfig?: EmailFooterConfig | null;
  /** Large banner image at the very top of the email card. */
  heroImageUrl?: string | null;
};

const COLORS = {
  bgPrimary: "#F7FBF7",
  bgCard: "#FFFFFF",
  green: "#2D7A47",
  greenDark: "#1F5C34",
  gold: "#F0B429",
  goldDark: "#D99B0F",
  textPrimary: "#1A2E1A",
  textMuted: "#5A7A5A",
  footerBg: "#EEF7EE",
} as const;

const MARKER = "<!-- hc-email-template -->";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  return false;
}

/** Header band dimensions per size — compact keeps the content near the top. */
const HEADER_SIZES: Record<
  EmailHeaderSize,
  {
    padding: string;
    title: number;
    tagline: number;
    subtitle: number;
    gap: number;
    logoHeight: number;
    logoGap: number;
  }
> = {
  compact: { padding: "14px 24px", title: 20, tagline: 13, subtitle: 12, gap: 4, logoHeight: 48, logoGap: 8 },
  normal: { padding: "24px 28px", title: 24, tagline: 14, subtitle: 12, gap: 6, logoHeight: 72, logoGap: 12 },
  large: { padding: "36px 28px", title: 28, tagline: 15, subtitle: 13, gap: 10, logoHeight: 96, logoGap: 16 },
};

function headerBand(footer: EmailFooterConfig): string {
  if (footer.header_enabled === false) return "";

  const bg = footer.header_bg_color?.trim() || COLORS.green;
  const title = (footer.header_title ?? "").trim();
  const tagline = (footer.header_tagline ?? "").trim();
  const subtitle = (footer.header_subtitle ?? "").trim();
  const imageUrl = footer.header_image_url?.trim() ?? "";
  const fullWidth = Boolean(footer.header_image_full_width);
  const size = HEADER_SIZES[footer.header_size] ?? HEADER_SIZES.large;

  const hasText = Boolean(title || tagline || subtitle);
  if (!imageUrl && !hasText) return "";

  const image = imageUrl
    ? fullWidth
      ? `<img src="${escapeHtml(imageUrl)}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none" />`
      : `<img src="${escapeHtml(imageUrl)}" alt="" width="160" style="display:block;margin:0 auto ${size.logoGap}px;width:auto;max-width:180px;max-height:${size.logoHeight}px;height:auto;border:0;outline:none" />`
    : "";

  if (fullWidth && imageUrl && !hasText) {
    return `
        <tr>
          <td style="padding:0;line-height:0;font-size:0;background-color:${escapeHtml(bg)}">
            ${image}
          </td>
        </tr>`;
  }

  const textBlock = hasText
    ? `${title ? `<p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:${size.title}px;font-weight:600;color:#ffffff;line-height:1.2">${escapeHtml(title)}</p>` : ""}
            ${tagline ? `<p style="margin:${title ? `${size.gap}px` : "0"} 0 0;font-size:${size.tagline}px;color:rgba(255,255,255,0.9);line-height:1.4">${escapeHtml(tagline)}</p>` : ""}
            ${subtitle ? `<p style="margin:${Math.min(size.gap, 6)}px 0 0;font-size:${size.subtitle}px;color:rgba(255,255,255,0.75);line-height:1.4">${escapeHtml(subtitle)}</p>` : ""}`
    : "";

  const fullWidthRow =
    fullWidth && imageUrl
      ? `
        <tr>
          <td style="padding:0;line-height:0;font-size:0;background-color:${escapeHtml(bg)}">
            ${image}
          </td>
        </tr>`
      : "";

  const logoInBand = !fullWidth && imageUrl ? image : "";

  if (!logoInBand && !textBlock && !fullWidthRow) return "";

  const band =
    logoInBand || textBlock
      ? `
        <tr>
          <td style="background-color:${escapeHtml(bg)};padding:${size.padding};text-align:center">
            ${logoInBand}
            ${textBlock}
          </td>
        </tr>`
      : "";

  return `${fullWidthRow}${band}`;
}

function copyrightLine(footer: EmailFooterConfig, year: number): string {
  if (footer.copyright_enabled === false) return "";
  const name =
    footer.header_title?.trim() ||
    footer.brand_name?.trim() ||
    siteConfig.brand;
  return `
            <p style="margin:20px 0 0;font-size:11px;color:${COLORS.textMuted};line-height:1.5;text-align:center">
              © ${year} ${escapeHtml(name)}
            </p>`;
}

function ctaBlock(cta: EmailCta): string {
  const rawHref = cta.href.trim();
  // A form invitation goes out as one email; the worker fills {{form_url}}
  // with each person's own link, which the server built.
  if (!cta.label.trim() || !rawHref || (rawHref !== "{{form_url}}" && !isSafeHref(rawHref))) {
    return "";
  }
  const label = escapeHtml(cta.label.trim());
  const href = escapeHtml(cta.href.trim());
  return `
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:28px">
  <tr>
    <td align="center">
      <a href="${href}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:${COLORS.gold};color:${COLORS.textPrimary};font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:10px;mso-padding-alt:0">
        <!--[if mso]><i style="letter-spacing:32px;mso-font-width:-100%;mso-text-raise:30pt">&nbsp;</i><![endif]-->
        <span style="mso-text-raise:15pt">${label}</span>
        <!--[if mso]><i style="letter-spacing:32px;mso-font-width:-100%">&nbsp;</i><![endif]-->
      </a>
    </td>
  </tr>
</table>`;
}

function resolveFooterConfig(
  locale: "bg" | "en",
  footerConfig?: EmailFooterConfig | null,
): EmailFooterConfig {
  if (footerConfig) return footerConfig;
  const defaults = DEFAULT_EMAIL_FOOTER[locale];
  return { id: "", updated_at: "", ...defaults };
}

/** Full branded HTML email — header, body, optional CTA, footer. */
export function composeBrandedEmail(options: ComposeEmailOptions): string {
  const {
    bodyHtml: rawBodyHtml,
    locale = "bg",
    cta,
    unsubscribeHref,
    footerConfig,
    heroImageUrl,
  } = options;

  if (rawBodyHtml.includes(MARKER)) {
    return rawBodyHtml;
  }

  // The preview text rides inside the body; it must be the first text after
  // <body>, ahead of the header band, or inboxes preview the header instead.
  const { preheader, body: bodyHtml } = splitPreheader(rawBodyHtml);

  const year = new Date().getFullYear();
  const button = cta ? ctaBlock(cta) : "";
  const footer = resolveFooterConfig(locale, footerConfig);
  const signatureFooter = renderEmailSignatureAndFooter(
    footer,
    locale,
    unsubscribeHref,
  );
  const heroRow = renderEmailHeroImage(heroImageUrl);
  const headerRow = headerBand(footer);
  const yearLine = copyrightLine(footer, year);

  return `<!DOCTYPE html>
<html lang="${locale === "en" ? "en" : "bg"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${escapeHtml((footer.header_title ?? "").trim() || siteConfig.brand)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.bgPrimary};font-family:Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased">
${renderPreheader(preheader)}
${MARKER}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${COLORS.bgPrimary}">
  <tr>
    <td align="center" style="padding:32px 16px">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:${COLORS.bgCard};border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(61,43,31,0.08)">
        ${heroRow}
        ${headerRow}
        <tr>
          <td style="padding:32px 28px;color:${COLORS.textPrimary};font-size:16px;line-height:1.65">
            ${bodyHtml}
            ${button}
          </td>
        </tr>
        <tr>
          <td style="background-color:${COLORS.footerBg};padding:24px 28px;border-top:1px solid rgba(155,123,106,0.15)">
            ${signatureFooter}
            ${yearLine}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}
