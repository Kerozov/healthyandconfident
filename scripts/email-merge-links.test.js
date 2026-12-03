import { describe, expect, test } from "bun:test";
import { composeBrandedEmail } from "../lib/email/layout";
import { renderEmailSignatureAndFooter } from "../lib/email/footer-html";
import { DEFAULT_EMAIL_FOOTER } from "../lib/email/footer-defaults";

const footerBg = { id: "", updated_at: "", ...DEFAULT_EMAIL_FOOTER.bg };

// Campaigns and form invitations are built once and sent to many people; the
// worker fills these tags per person. The footer and the form button used to
// drop them as unsafe links.
describe("links the worker fills per person", () => {
  test("campaign footer keeps the visible „Отписване“ link", () => {
    const html = composeBrandedEmail({
      bodyHtml: "<p>Здравей</p>",
      locale: "bg",
      unsubscribeHref: "{{unsubscribe_url}}",
      footerConfig: footerBg,
    });
    expect(html).toContain('href="{{unsubscribe_url}}"');
    expect(html).toContain(">Отписване</a>");
  });

  test("English footer says Unsubscribe", () => {
    const html = composeBrandedEmail({
      bodyHtml: "<p>Hi</p>",
      locale: "en",
      unsubscribeHref: "{{unsubscribe_url}}",
    });
    expect(html).toContain('href="{{unsubscribe_url}}"');
    expect(html).toContain(">Unsubscribe</a>");
  });

  test("form invitation keeps its „Отвори формата“ button", () => {
    const html = composeBrandedEmail({
      bodyHtml: "<p>Попълни формата</p>",
      locale: "bg",
      cta: { label: "Отвори формата", href: "{{form_url}}" },
      unsubscribeHref: "{{unsubscribe_url}}",
      footerConfig: footerBg,
    });
    expect(html).toContain('href="{{form_url}}"');
    expect(html).toContain("Отвори формата");
  });

  test("a real link still works as before", () => {
    const footer = renderEmailSignatureAndFooter(
      footerBg,
      "bg",
      "https://www.healthyandconfident.co.uk/api/unsubscribe?token=t&locale=bg",
    );
    expect(footer).toContain(
      'href="https://www.healthyandconfident.co.uk/api/unsubscribe?token=t&amp;locale=bg"',
    );
  });

  test("other tags and unsafe links are still dropped", () => {
    for (const href of ["{{name}}", "{{email}}", "javascript:alert(1)", "//evil.test/x", "{{ unsubscribe_url }}x"]) {
      expect(renderEmailSignatureAndFooter(footerBg, "bg", href)).not.toContain("Отписване</a>");
      const html = composeBrandedEmail({
        bodyHtml: "<p>x</p>",
        locale: "bg",
        cta: { label: "Бутон", href },
        footerConfig: footerBg,
      });
      expect(html).not.toContain(">Бутон</span>");
    }
  });
});
