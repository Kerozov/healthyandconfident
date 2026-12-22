"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { CampaignStatRow } from "@/lib/admin/email-stats";
import { CampaignRecipientsPanel } from "@/components/admin/campaign-recipients-panel";
import {
  BuyersPill,
  FilterChips,
  RateBar,
  SearchBox,
} from "@/components/admin/email-stats-parts";
import { formatNumber } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";

export function CampaignsTab({ campaigns }: { campaigns: CampaignStatRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"date" | "open" | "click" | "buyers">("date");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = campaigns.filter(
      (c) => !q || c.subject.toLowerCase().includes(q) || c.segment.toLowerCase().includes(q),
    );
    const by = {
      date: (a: CampaignStatRow, b: CampaignStatRow) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""),
      open: (a: CampaignStatRow, b: CampaignStatRow) => b.openRate - a.openRate,
      click: (a: CampaignStatRow, b: CampaignStatRow) => b.clickRate - a.clickRate,
      buyers: (a: CampaignStatRow, b: CampaignStatRow) => (b.buyers ?? -1) - (a.buyers ?? -1),
    }[sort];
    return [...list].sort(by);
  }, [campaigns, query, sort]);

  if (campaigns.length === 0) {
    return (
      <p className="rounded-2xl border border-ink/10 bg-white p-8 text-center text-sm text-ink-soft">
        Няма кампании за избрания период.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={query} onChange={setQuery} placeholder="Търси кампания" />
        <FilterChips
          label="Подреди кампаниите"
          active={sort}
          onChange={setSort}
          options={[
            { id: "date", label: "Най-нови" },
            { id: "open", label: "Най-отваряни" },
            { id: "click", label: "Най-кликани" },
            { id: "buyers", label: "Най-много купили" },
          ]}
        />
      </div>

      <ul className="space-y-3">
        {rows.map((c, i) => {
          const open = openId === c.id;
          return (
            <li
              key={c.id}
              className={cn(
                "animate-fade-up overflow-hidden rounded-2xl border bg-white transition motion-reduce:animate-none",
                open ? "border-forest-300 shadow-md" : "border-ink/10 hover:border-forest-200 hover:shadow-sm",
              )}
              style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
            >
              <button
                type="button"
                onClick={() => setOpenId(open ? null : c.id)}
                aria-expanded={open}
                disabled={!c.hasRecipients}
                className="grid w-full gap-4 p-4 text-left disabled:cursor-default md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_6rem] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{c.subject}</p>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {c.sentAt ? formatDate(c.sentAt, "bg") : "-"} · {formatNumber(c.sent)} изпратени
                    {c.segment ? ` · ${c.segment}` : ""}
                    {c.failed + c.bounced > 0 && (
                      <span className="text-coral-700">
                        {" "}
                        · {formatNumber(c.failed + c.bounced)} проблемни
                      </span>
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft/70">Отворили</p>
                  <RateBar value={c.openRate} />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft/70">Кликнали</p>
                  <RateBar value={c.clickRate} tone="sky" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft/70">Купили до 7 дни</p>
                  <BuyersPill count={c.buyers} />
                </div>
                <span className="flex items-center justify-end text-ink-soft">
                  {c.hasRecipients ? (
                    <ChevronDown className={cn("h-5 w-5 transition-transform", open && "rotate-180")} aria-hidden />
                  ) : (
                    <span className="text-right text-[11px] leading-tight">стара, без детайл</span>
                  )}
                </span>
              </button>
              {open && (
                <div className="animate-fade-in border-t border-ink/5 bg-cream-2/30 p-4">
                  <CampaignRecipientsPanel campaignId={c.id} subject={c.subject} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
