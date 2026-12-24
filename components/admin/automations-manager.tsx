"use client";

import { useMemo, useState, useTransition, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Trash2,
  Save,
  Check,
  RefreshCw,
  Send,
  MailOpen,
  Loader2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  List,
  UserPlus,
  UserMinus,
  Copy,
  ClipboardCopy,
  ClipboardPaste,
  Users,
  Megaphone,
  X,
  Eye,
} from "lucide-react";
import type { FormTemplateRecord } from "@/lib/forms/types";
import type {
  Automation,
  AutomationChannel,
  AutomationTrigger,
  AutomationStats,
  Segment,
  SegmentGroup,
  SiteProduct,
  SiteGuide,
} from "@/lib/supabase/types";
import {
  createAutomation,
  updateAutomation,
  deleteAutomation,
  duplicateAutomation,
  toggleAutomationEnabled,
  syncAllAutomations,
  syncAutomation,
  getAutomationStatsMap,
  getAutomationDeliveriesReport,
  resendAutomationToNonOpeners,
} from "@/app/(admin)/admin/actions";
import { AutomationReportPanel } from "@/components/admin/automation-report-panel";
import type {
  AutomationRecipientFilter,
  AutomationReport,
} from "@/lib/admin/automation-report";
import {
  requestAutomationSync,
  type AutomationSyncResult,
} from "@/lib/admin/automation-sync-client";
import {
  CopyEmailButton,
  PasteEmailButton,
  useCopiedEmail,
} from "@/components/admin/email-clipboard";
import {
  copiedEmailFromAutomation,
  writeCopiedEmail,
  type CopiedEmail,
  type CopiedEmailVersion,
} from "@/lib/email/content-clipboard";
import { AudienceTargetChecklist } from "@/components/admin/segment-checklist";
import { AutomationFlowView, flattenAutomationsForDisplay, TRIGGER_SECTION_LABELS } from "@/components/admin/automation-flow";
import { Field, Input, Select, Card } from "@/components/admin/fields";
import { SmsComposeFields } from "@/components/admin/sms-compose-fields";
import { TestEmailSender } from "@/components/admin/test-email-sender";
import { TestSmsSender } from "@/components/admin/test-sms-sender";
import { AutomationSendNowDialog } from "@/components/admin/automation-send-now-dialog";
import { AutomationPreviewDialog } from "@/components/admin/automation-preview-dialog";
import { buildSmsBody, checkSmsCompose, splitMessageAndLink } from "@/lib/sms/compose-validation";
import { TabList } from "@/components/admin/ui";
import { WorkspaceEditor, WorkspacePanel } from "@/components/admin/workspace-editor";
import { EmailTemplatePreview } from "@/components/admin/email-template-preview";
import { EmailBuilder } from "@/components/admin/email-builder";
import { PurchaseProductPicker } from "@/components/admin/purchase-product-picker";
import { SignupSourcePicker } from "@/components/admin/signup-source-picker";
import { SubscriberOriginPicker } from "@/components/admin/subscriber-origin-picker";
import {
  ALL_SUBSCRIBER_ORIGINS,
  DEFAULT_SUBSCRIBER_ORIGINS,
  formatSubscriberOriginsLine,
  subscriberOriginsFromStored,
  type SubscriberOrigin,
} from "@/lib/automation/subscriber-origins";
import { formatSignupSourcesLine } from "@/lib/automation/signup-sources";
import {
  AUTOMATION_TRIGGER_META,
  AUTOMATION_TRIGGERS,
} from "@/lib/automation/triggers";
import {
  parseFormAnswerConditions,
  formatFormAnswerConditionsLine,
  type FormAnswerCondition,
} from "@/lib/automation/form-conditions";
import {
  FormAnswerConditionsEditor,
  FormTriggerPicker,
} from "@/components/admin/form-answer-conditions";
import { hasRequiredEmailField } from "@/lib/forms/required-email";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

type ScheduleMode = "immediate" | "delay" | "fixed";

function getScheduleMode(form: {
  delay_days: number;
  send_date: string;
}): ScheduleMode {
  if (form.send_date.trim()) return "fixed";
  if (form.delay_days > 0) return "delay";
  return "immediate";
}

function buildSchedulePreview(
  form: {
    delay_days: number;
    delay_minutes: number;
    send_time: string;
    send_date: string;
    after_automation_id: string;
    subscriber_origins: SubscriberOrigin[];
    new_subscribers_only: boolean;
  },
  triggerLabel: string,
  afterName?: string,
): string {
  const time = form.send_time || "09:00";
  const originsLine = formatSubscriberOriginsLine(form.subscriber_origins);
  const audience = originsLine
    ? originsLine
    : form.new_subscribers_only
      ? "нови + вече регистрирани (по подразбиране)"
      : "всички типове запис";

  let when: string;
  if (form.send_date.trim()) {
    when = `на ${form.send_date} в ${time}`;
  } else if (form.delay_days > 0) {
    when = `след ${form.delay_days} ${form.delay_days === 1 ? "ден" : "дни"} в ${time}`;
  } else if (form.after_automation_id && form.delay_minutes > 0) {
    when = `след ${form.delay_minutes} мин.`;
  } else if (form.after_automation_id) {
    when = "веднага след предишната";
  } else {
    when = "веднага";
  }

  if (afterName) {
    return `След „${afterName}“ → ${when}. ${audience}.`;
  }
  return `При „${triggerLabel}“ → ${when}. ${audience}.`;
}

function scheduleSummary(a: Automation, automations: AutomationRow[]): string {
  const time = a.send_time || "09:00";
  const after = a.after_automation_id
    ? automations.find((x) => x.id === a.after_automation_id)?.name
    : null;

  let when: string;
  if (a.send_date) {
    when = `${a.send_date} в ${time}`;
  } else if ((a.delay_days ?? 0) > 0) {
    when = `+${a.delay_days} дн. в ${time}`;
  } else if ((a.delay_minutes ?? 0) > 0) {
    when = `+${a.delay_minutes} мин.`;
  } else {
    when = after ? "веднага след" : "веднага";
  }

  if (after) return `След „${after}“ → ${when}`;
  return when;
}

const TRIGGER_OPTIONS: {
  value: AutomationTrigger;
  label: string;
  hint: string;
}[] = AUTOMATION_TRIGGERS.map((value) => ({
  value,
  ...AUTOMATION_TRIGGER_META[value],
}));

function TogglePair({
  label,
  hint,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  options: { trueLabel: string; falseLabel: string };
  disabled?: boolean;
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <div className="inline-flex rounded-xl border border-ink/15 bg-cream-2/40 p-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(true)}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50",
            value
              ? "bg-forest-600 text-cream shadow-sm"
              : "text-ink-soft hover:bg-ink/5",
          )}
        >
          {options.trueLabel}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(false)}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50",
            !value
              ? "bg-ink/15 text-ink shadow-sm"
              : "text-ink-soft hover:bg-ink/5",
          )}
        >
          {options.falseLabel}
        </button>
      </div>
      {hint && <p className="mt-1.5 text-xs text-ink-soft/70">{hint}</p>}
    </div>
  );
}

function triggerSummary(a: Automation): string {
  const t = TRIGGER_OPTIONS.find((x) => x.value === a.trigger_event);
  return t?.label ?? a.trigger_event;
}

function audienceSummary(a: Automation): string {
  const line = formatSubscriberOriginsLine(
    subscriberOriginsFromStored(a.subscriber_origins, a.new_subscribers_only),
  );
  return line ? `тип: ${line}` : "тип: по подразбиране";
}

type AutomationRow = Automation & AutomationStats;

/** Shown until the list tab asks the server for the real counters. */
const EMPTY_STATS: AutomationStats = {
  sent_count: 0,
  scheduled_count: 0,
  failed_count: 0,
  opened_count: 0,
  delivered_count: 0,
  bounced_count: 0,
  not_opened_count: 0,
  clicked_count: 0,
  unique_clickers_count: 0,
  total_clicks: 0,
  last_synced_at: null,
};

function openRate(a: AutomationRow) {
  if (!a.sent_count) return 0;
  return Math.round((a.opened_count / a.sent_count) * 100);
}

function pct(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

function formatAutomationAudienceLine(
  a: Automation,
  groups: SegmentGroup[],
  segments: Segment[],
): string | null {
  const includeParts: string[] = [];
  for (const groupId of a.group_ids ?? []) {
    const group = groups.find((g) => g.id === groupId);
    if (group) includeParts.push(`сегмент: ${group.name}`);
  }
  for (const key of a.segment_keys ?? []) {
    const segment = segments.find((s) => s.key === key);
    includeParts.push(segment?.name ?? key);
  }

  const excludeParts: string[] = [];
  for (const groupId of a.exclude_group_ids ?? []) {
    const group = groups.find((g) => g.id === groupId);
    if (group) excludeParts.push(group.name);
  }
  for (const key of a.exclude_segment_keys ?? []) {
    const segment = segments.find((s) => s.key === key);
    excludeParts.push(segment?.name ?? key);
  }

  if (includeParts.length === 0 && excludeParts.length === 0) return null;

  const logic = a.audience_logic === "all" ? " AND " : " | ";
  const include =
    includeParts.length > 0
      ? includeParts.join(logic)
      : "всички";
  const exclude =
    excludeParts.length > 0 ? ` · без: ${excludeParts.join(", ")}` : "";
  return `${include}${exclude}`;
}

function Metric({
  label,
  value,
  tone,
  onClick,
  active,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "good" | "bad" | "muted" | "warn";
  /** Opens the recipient list filtered to exactly these people. */
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <p
        className={cn(
          "font-display text-lg font-semibold leading-none",
          tone === "good" && "text-forest-600",
          tone === "bad" && "text-coral-600",
          tone === "warn" && "text-gold-600",
          tone === "muted" && "text-ink-soft",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-ink-soft/60">
        {label}
      </p>
    </>
  );
  if (!onClick) return <div className="min-w-[64px]">{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Виж кои са - ${label.toLowerCase()}`}
      className={cn(
        "-mx-2 -my-1 min-w-[64px] rounded-lg px-2 py-1 text-left transition-colors hover:bg-forest-50",
        active && "bg-forest-50 ring-1 ring-forest-400/50",
      )}
    >
      {body}
    </button>
  );
}

const VIEW_STORAGE_KEY = "admin:automations-view";

/** How many times one visit keeps pulling opens while a backlog is left. */
const MAX_BACKGROUND_SYNC_RUNS = 5;

function SummaryTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-ink/10 bg-white px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft/70">
        {label}
      </p>
      <p className="mt-1 font-display text-xl font-semibold leading-none text-ink">
        {value}
      </p>
      {sub && <p className="mt-1 text-[11px] text-ink-soft">{sub}</p>}
    </div>
  );
}

const EMPTY_FORM = {
  name: "",
  channel: "email" as AutomationChannel,
  trigger_event: "new_subscriber" as AutomationTrigger,
  enabled: false,
  segment_keys: [] as string[],
  group_ids: [] as string[],
  audience_logic: "any" as "any" | "all",
  exclude_group_ids: [] as string[],
  exclude_segment_keys: [] as string[],
  purchase_product_ids: [] as string[],
  signup_sources: [] as string[],
  subscriber_origins: [...DEFAULT_SUBSCRIBER_ORIGINS] as SubscriberOrigin[],
  new_subscribers_only: true,
  trigger_form_id: "",
  form_answer_conditions: [] as FormAnswerCondition[],
  after_automation_id: "" as string,
  delay_days: 0,
  delay_minutes: 0,
  send_time: "09:00",
  send_date: "",
  subject_bg: "",
  html_bg: "",
  cta_label_bg: "",
  cta_url_bg: "",
  subject_en: "",
  html_en: "",
  cta_label_en: "",
  cta_url_en: "",
  attachment_path_bg: "",
  attachment_filename_bg: "",
  attachment_path_en: "",
  attachment_filename_en: "",
  hero_image_url_bg: "",
  hero_image_url_en: "",
  sms_bg: "",
  sms_en: "",
  signature_enabled: true,
  sort_order: 0,
};

function automationToForm(a: Automation): typeof EMPTY_FORM {
  return {
    name: a.name,
    channel: a.channel,
    trigger_event: a.trigger_event,
    enabled: a.enabled,
    segment_keys: a.segment_keys ?? [],
    group_ids: a.group_ids ?? [],
    audience_logic: a.audience_logic === "all" ? "all" : "any",
    exclude_group_ids: a.exclude_group_ids ?? [],
    exclude_segment_keys: a.exclude_segment_keys ?? [],
    purchase_product_ids: a.purchase_product_ids ?? [],
    signup_sources: a.signup_sources ?? [],
    subscriber_origins: subscriberOriginsFromStored(
      a.subscriber_origins,
      a.new_subscribers_only,
    ),
    new_subscribers_only: a.new_subscribers_only,
    trigger_form_id: a.trigger_form_id ?? "",
    form_answer_conditions: parseFormAnswerConditions(a.form_answer_conditions),
    after_automation_id: a.after_automation_id ?? "",
    delay_days: a.delay_days ?? 0,
    delay_minutes: a.delay_minutes ?? 0,
    send_time: a.send_time ?? "09:00",
    send_date: a.send_date ?? "",
    subject_bg: a.subject_bg,
    html_bg: a.html_bg,
    cta_label_bg: a.cta_label_bg ?? "",
    cta_url_bg: a.cta_url_bg ?? "",
    subject_en: a.subject_en,
    html_en: a.html_en,
    cta_label_en: a.cta_label_en ?? "",
    cta_url_en: a.cta_url_en ?? "",
    attachment_path_bg: a.attachment_path_bg ?? "",
    attachment_filename_bg: a.attachment_filename_bg ?? "",
    attachment_path_en: a.attachment_path_en ?? "",
    attachment_filename_en: a.attachment_filename_en ?? "",
    hero_image_url_bg: a.hero_image_url_bg ?? "",
    hero_image_url_en: a.hero_image_url_en ?? "",
    sms_bg: a.sms_bg,
    sms_en: a.sms_en,
    signature_enabled: a.signature_enabled,
    sort_order: a.sort_order,
  };
}

export function AutomationsManager({
  automations: rules,
  segments,
  groups,
  products,
  guides = [],
  forms,
}: {
  automations: Automation[];
  segments: Segment[];
  groups: SegmentGroup[];
  products: SiteProduct[];
  guides?: SiteGuide[];
  forms: FormTemplateRecord[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [report, setReport] = useState<AutomationReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportFilter, setReportFilter] = useState<AutomationRecipientFilter>("all");
  const [syncingReport, setSyncingReport] = useState(false);
  /** Guards against a slow report landing after another one was opened. */
  const reportRequest = useRef(0);
  const [viewTab, setViewTab] = useState<"list" | "flow">("flow");
  const [contentLocale, setContentLocale] = useState<"bg" | "en">("bg");
  const [smsLinks, setSmsLinks] = useState({ bg: "", en: "" });
  /** Copied automation, waiting to be pasted somewhere in the flow. */
  const [clipboard, setClipboard] = useState<{ id: string; name: string } | null>(null);
  /** Email content copied for a campaign (or another automation). */
  const copiedEmail = useCopiedEmail();
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  /** Step whose "send now" dialog is open. */
  const [sendNowFor, setSendNowFor] = useState<AutomationRow | null>(null);
  const [previewFor, setPreviewFor] = useState<AutomationRow | null>(null);

  /**
   * Counters live here, not in the server payload: the flow tab shows none of
   * them, so they are fetched the first time the list tab is opened.
   */
  const [statsById, setStatsById] = useState<Record<string, AutomationStats> | null>(
    null,
  );
  const [loadingStats, setLoadingStats] = useState(false);

  const automations = useMemo<AutomationRow[]>(
    () => rules.map((a) => ({ ...a, ...EMPTY_STATS, ...(statsById?.[a.id] ?? {}) })),
    [rules, statsById],
  );

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      setStatsById(await getAutomationStatsMap());
    } finally {
      setLoadingStats(false);
    }
  }, []);

  /**
   * Opens come from the worker. Pulled in the background whenever the list is
   * opened, so the counters fill in on their own instead of waiting for
   * "Обнови"; a big backlog is worked through over a few runs.
   */
  const backgroundSync = useRef<Promise<AutomationSyncResult> | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);

  const syncInBackground = useCallback((): Promise<AutomationSyncResult> => {
    if (backgroundSync.current) return backgroundSync.current;
    setSyncingAll(true);
    const run = (async () => {
      let total: AutomationSyncResult = { ok: true, synced: 0, total: 0, remaining: 0 };
      for (let i = 0; i < MAX_BACKGROUND_SYNC_RUNS; i++) {
        const res = await requestAutomationSync();
        total = {
          ok: res.ok,
          synced: total.synced + res.synced,
          total: total.total + res.total,
          remaining: res.remaining,
        };
        if (res.synced > 0) await loadStats();
        if (!res.ok || res.remaining === 0) break;
      }
      setSyncedAt(new Date());
      return total;
    })().finally(() => {
      backgroundSync.current = null;
      setSyncingAll(false);
    });
    backgroundSync.current = run;
    return run;
  }, [loadStats]);

  const openList = useCallback(() => {
    void loadStats().then(() => syncInBackground());
  }, [loadStats, syncInBackground]);

  // The last view sticks — whoever works from the list lands on it next time.
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    } catch {
      /* storage blocked — stay on the flow */
    }
    if (stored === "list") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setViewTab("list");
      openList();
    }
  }, [openList]);

  /** Manual full refresh — re-asks the worker about everyone not yet opened. */
  const refreshAll = useCallback(() => {
    setNote(null);
    startTransition(async () => {
      const res = await syncAllAutomations();
      if (res.message) setNote(res.message);
      await loadStats();
      setSyncedAt(new Date());
    });
  }, [loadStats]);

  const emailTotals = useMemo(() => {
    if (!statsById) return null;
    let sent = 0;
    let delivered = 0;
    let opened = 0;
    let clickers = 0;
    let scheduled = 0;
    let bounced = 0;
    for (const a of automations) {
      if (a.channel !== "email") continue;
      sent += a.sent_count;
      delivered += a.delivered_count;
      opened += a.opened_count;
      clickers += a.unique_clickers_count;
      scheduled += a.scheduled_count;
      bounced += a.bounced_count;
    }
    return { sent, delivered, opened, clickers, scheduled, bounced };
  }, [automations, statsById]);

  const otherAutomations = automations
    .filter((a) => (editingId === "new" ? true : a.id !== editingId))
    .sort((a, b) => a.name.localeCompare(b.name, "bg"));

  const afterAutomationName = form.after_automation_id
    ? otherAutomations.find((a) => a.id === form.after_automation_id)?.name
    : undefined;

  const scheduleMode = getScheduleMode(form);

  function openNew(channel: AutomationChannel = "email") {
    setEditingId("new");
    setForm({
      ...EMPTY_FORM,
      channel,
      sort_order: (automations.length + 1) * 10,
    });
    setSmsLinks({ bg: "", en: "" });
    setError(null);
    setSaved(false);
  }

  /**
   * New step chained after `parent` — copies trigger, audience, product filter.
   * From the list the view stays the list: the editor covers the screen either
   * way, and whoever works from the list expects to land back on it.
   */
  function openNewAfter(parent: AutomationRow, stayInList = false) {
    if (!stayInList) setViewTab("flow");
    setEditingId("new");
    setContentLocale("bg");
    setForm({
      ...EMPTY_FORM,
      channel: parent.channel,
      trigger_event: parent.trigger_event,
      enabled: false,
      segment_keys: [...(parent.segment_keys ?? [])],
      group_ids: [...(parent.group_ids ?? [])],
      audience_logic: parent.audience_logic === "all" ? "all" : "any",
      exclude_group_ids: [...(parent.exclude_group_ids ?? [])],
      exclude_segment_keys: [...(parent.exclude_segment_keys ?? [])],
      purchase_product_ids: [...(parent.purchase_product_ids ?? [])],
      signup_sources: [...(parent.signup_sources ?? [])],
      subscriber_origins: subscriberOriginsFromStored(
        parent.subscriber_origins,
        parent.new_subscribers_only,
      ),
      new_subscribers_only: parent.new_subscribers_only,
      trigger_form_id: parent.trigger_form_id ?? "",
      form_answer_conditions: parseFormAnswerConditions(
        parent.form_answer_conditions,
      ),
      after_automation_id: parent.id,
      delay_days: 0,
      delay_minutes: 15,
      send_time: parent.send_time || "09:00",
      send_date: "",
      name: `${parent.name} - следваща`,
      sort_order: (parent.sort_order ?? 0) + 10,
    });
    setSmsLinks({ bg: "", en: "" });
    setError(null);
    setSaved(false);
  }

  function openEdit(a: AutomationRow) {
    setEditingId(a.id);
    const base = automationToForm(a);
    const bg = splitMessageAndLink(a.sms_bg);
    const en = splitMessageAndLink(a.sms_en);
    setForm({
      ...base,
      sms_bg: bg.message,
      sms_en: en.message,
    });
    setSmsLinks({ bg: bg.link, en: en.link });
    setError(null);
    setSaved(false);
  }

  function openEditFromFlow(a: AutomationRow) {
    setViewTab("flow");
    openEdit(a);
  }

  /**
   * What the editor held when it opened. X, Escape and „Отказ“ used to drop a
   * half-written email or SMS without a word; now they ask first when the
   * form differs from this.
   */
  const editorBaseline = useRef<string | null>(null);
  useEffect(() => {
    editorBaseline.current = editingId ? JSON.stringify({ form, smsLinks }) : null;
    // Only when an editor opens or switches — not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  function requestCloseEditor() {
    const dirty =
      editorBaseline.current !== null &&
      editorBaseline.current !== JSON.stringify({ form, smsLinks });
    if (dirty && !confirm("Има незапазени промени. Да затворя ли без да ги запазя?")) {
      return;
    }
    closeEditor();
  }

  function closeEditor() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSmsLinks({ bg: "", en: "" });
    setError(null);
  }

  function save() {
    setError(null);
    if (
      form.trigger_event === "purchase" &&
      (form.purchase_product_ids?.filter(Boolean).length ?? 0) === 0
    ) {
      setError("При „След покупка“ избери поне един продукт.");
      return;
    }
    if (form.trigger_event === "form_submit") {
      if (!form.trigger_form_id) {
        setError("При „След форма“ избери форма.");
        return;
      }
      const selectedForm = forms.find((f) => f.id === form.trigger_form_id);
      if (selectedForm && !hasRequiredEmailField(selectedForm.fields)) {
        setError("Формата трябва да има задължителен имейл.");
        return;
      }
      const incomplete = form.form_answer_conditions.some(
        (c) => c.field_id && c.values.length === 0,
      );
      if (incomplete) {
        setError("Избери поне един отговор за всяко условие, или премахни реда.");
        return;
      }
    }
    if (
      form.trigger_event === "segment_entry" &&
      (form.segment_keys?.filter(Boolean).length ?? 0) === 0 &&
      (form.group_ids?.filter(Boolean).length ?? 0) === 0
    ) {
      setError("При „Влизане в група“ избери поне една група или сегмент във „Включване“.");
      return;
    }
    if (form.channel === "sms") {
      const bgCheck = checkSmsCompose(form.sms_bg, smsLinks.bg);
      const enCheck = checkSmsCompose(form.sms_en, smsLinks.en);
      if (!bgCheck.ok) {
        setError(`SMS BG: ${bgCheck.errors[0]}`);
        return;
      }
      if (form.sms_en.trim() && !enCheck.ok) {
        setError(`SMS EN: ${enCheck.errors[0]}`);
        return;
      }
    }
    startTransition(async () => {
      const payload = {
        ...form,
        sms_bg: buildSmsBody(form.sms_bg, smsLinks.bg),
        sms_en: buildSmsBody(form.sms_en, smsLinks.en),
        after_automation_id: form.after_automation_id || null,
        send_date: form.send_date.trim() || null,
        trigger_form_id: form.trigger_form_id || null,
        form_answer_conditions: parseFormAnswerConditions(
          form.form_answer_conditions,
        ),
      };
      const res =
        editingId === "new"
          ? await createAutomation(payload)
          : await updateAutomation(editingId!, payload);
      if (!res.ok) {
        setError(res.message || "Failed");
        return;
      }
      setSaved(true);
      closeEditor();
      router.refresh();
    });
  }

  function remove(id: string, name: string) {
    const childCount = automations.filter((a) => a.after_automation_id === id).length;
    const parentId = automations.find((a) => a.id === id)?.after_automation_id;
    const parentName = parentId
      ? automations.find((a) => a.id === parentId)?.name
      : undefined;
    const childNote =
      childCount > 0
        ? `\n\nИма ${childCount} следващ${childCount === 1 ? "а стъпка" : "и стъпки"} - ${
            parentName
              ? `ще продължат след „${parentName}“.`
              : "ще станат начало на верига и ще тръгват направо от тригера."
          }`
        : "";
    if (!confirm(`Изтриване на „${name}“?${childNote}`)) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteAutomation(id);
      if (!res.ok) {
        setError(res.message || "Неуспешно изтриване");
        return;
      }
      if (editingId === id) closeEditor();
      setNote(`Изтрита: ${name}`);
      router.refresh();
    });
  }

  /** Remembers a step so it can be pasted as a copy elsewhere in the flow. */
  function copyAutomation(a: AutomationRow) {
    setClipboard({ id: a.id, name: a.name });
    setError(null);
    setNote(`Копирано: „${a.name}“. Избери къде да го поставиш.`);
  }

  /**
   * `after` = paste as the next step of that automation; `null` = paste as a new
   * chain start. The copy is always created disabled so the live chain stays
   * untouched until you review and enable it.
   */
  function pasteAutomation(after: AutomationRow | null) {
    if (!clipboard) return;
    const source = clipboard;
    const forksExisting = after
      ? automations.some((row) => row.after_automation_id === after.id)
      : false;
    setError(null);
    setNote(null);
    startTransition(async () => {
      const res = await duplicateAutomation(source.id, {
        after_automation_id: after ? after.id : null,
      });
      if (!res.ok) {
        setError(res.message || "Неуспешно копиране");
        return;
      }
      setNote(
        after
          ? forksExisting
            ? `Създадено копие „${res.name}“ като нов клон след „${after.name}“ - изключено, за да не спре текущата верига. Отвори го за редакция.`
            : `Създадено копие „${res.name}“ след „${after.name}“ - изключено, отвори го за редакция.`
          : `Създадено копие „${res.name}“ като нова верига - изключено, отвори го за редакция.`,
      );
      router.refresh();
    });
  }

  /** Straight duplicate that stays exactly where the original sits. */
  function duplicateInPlace(a: AutomationRow) {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const res = await duplicateAutomation(a.id);
      if (!res.ok) {
        setError(res.message || "Неуспешно копиране");
        return;
      }
      setNote(`Създадено копие „${res.name}“ - изключено, отвори го за редакция.`);
      router.refresh();
    });
  }

  function toggleEnabled(a: AutomationRow) {
    startTransition(async () => {
      await toggleAutomationEnabled(a.id, !a.enabled);
      router.refresh();
    });
  }

  function syncOne(id: string) {
    setBusyId(id);
    setNote(null);
    startTransition(async () => {
      const res = await syncAutomation(id);
      if (res.message) setNote(res.message);
      await loadStats();
      setBusyId(null);
    });
  }

  function resend(a: AutomationRow) {
    if (
      !confirm(
        `Resend "${a.name}" to ${a.not_opened_count} subscriber(s) who haven't opened it? (Bounced addresses are excluded.)`,
      )
    ) {
      return;
    }
    setBusyId(a.id);
    setNote(null);
    startTransition(async () => {
      const res = await resendAutomationToNonOpeners(a.id);
      setNote(res.message ?? null);
      await loadStats();
      setBusyId(null);
    });
  }

  /**
   * The per-person list: shown at once from what is stored, then refreshed
   * with whatever opens the worker has seen since the last check.
   */
  async function openRecipients(
    automationId: string,
    filter: AutomationRecipientFilter = "all",
  ) {
    setReportFilter(filter);
    if (expandedId === automationId && (report || loadingReport)) return;

    const requestId = ++reportRequest.current;
    const isCurrent = () => reportRequest.current === requestId;
    setExpandedId(automationId);
    setLoadingReport(true);
    setReport(null);
    setSyncingReport(false);
    try {
      const res = await getAutomationDeliveriesReport(automationId);
      if (isCurrent()) setReport(res.ok ? res.report : null);
    } catch {
      if (isCurrent()) setReport(null);
    } finally {
      if (isCurrent()) setLoadingReport(false);
    }
    if (!isCurrent()) return;

    setSyncingReport(true);
    try {
      const sync = await (backgroundSync.current ?? requestAutomationSync(automationId));
      if (!isCurrent() || sync.synced === 0) return;
      const fresh = await getAutomationDeliveriesReport(automationId);
      if (isCurrent() && fresh.ok) setReport(fresh.report);
      void loadStats();
    } catch {
      /* keep what is on screen */
    } finally {
      if (isCurrent()) setSyncingReport(false);
    }
  }

  function closeRecipients() {
    reportRequest.current += 1;
    setExpandedId(null);
    setReport(null);
    setLoadingReport(false);
    setSyncingReport(false);
  }

  function toggleDeliveries(automationId: string) {
    if (expandedId === automationId) closeRecipients();
    else void openRecipients(automationId);
  }

  /** One language of the editor's form as a copied-email version. */
  function applyCopiedVersion(
    target: typeof EMPTY_FORM,
    locale: "bg" | "en",
    version: CopiedEmailVersion,
  ): typeof EMPTY_FORM {
    return locale === "en"
      ? {
          ...target,
          subject_en: version.subject,
          html_en: version.html,
          cta_label_en: version.cta_label,
          cta_url_en: version.cta_url,
          attachment_path_en: version.attachment_path,
          attachment_filename_en: version.attachment_filename,
          hero_image_url_en: version.hero_image_url,
        }
      : {
          ...target,
          subject_bg: version.subject,
          html_bg: version.html,
          cta_label_bg: version.cta_label,
          cta_url_bg: version.cta_url,
          attachment_path_bg: version.attachment_path,
          attachment_filename_bg: version.attachment_filename,
          hero_image_url_bg: version.hero_image_url,
        };
  }

  /**
   * Both languages land in their own tab when the copy has both; a single
   * language (e.g. from a campaign) goes into the tab that is open now.
   */
  function pasteEmailIntoForm(copied: CopiedEmail) {
    const hasContent = [form.subject_bg, form.html_bg, form.subject_en, form.html_en].some(
      (v) => v.trim(),
    );
    if (hasContent && !confirm("Да заменя ли текущото съдържание с копирания имейл?")) {
      return;
    }
    let next = { ...form, signature_enabled: copied.signature_enabled };
    if (copied.bg && copied.en) {
      next = applyCopiedVersion(next, "bg", copied.bg);
      next = applyCopiedVersion(next, "en", copied.en);
    } else {
      const version = copied.bg ?? copied.en;
      if (version) next = applyCopiedVersion(next, contentLocale, version);
    }
    setForm(next);
    setNote(`Поставено съдържание от ${copied.source || "копие"} „${copied.name}“ - запази, за да остане.`);
  }

  function emailCopiedFromList(copied: CopiedEmail) {
    setCopiedNotice(copied.name);
  }

  /** Copy + straight into a new campaign that opens already filled. */
  function campaignFromAutomation(a: AutomationRow) {
    const copied = copiedEmailFromAutomation(a);
    if (!copied) {
      setError(`„${a.name}“ няма текст на имейла за копиране.`);
      return;
    }
    if (!writeCopiedEmail(copied)) {
      setError("Браузърът не позволи копиране - провери дали не е в частен режим.");
      return;
    }
    router.push("/admin/campaigns?paste=1");
  }

  const triggerMeta = TRIGGER_OPTIONS.find((t) => t.value === form.trigger_event);

  function setScheduleMode(mode: ScheduleMode) {
    if (mode === "immediate") {
      setForm({ ...form, delay_days: 0, send_date: "" });
      return;
    }
    if (mode === "delay") {
      setForm({
        ...form,
        send_date: "",
        delay_minutes: 0,
        delay_days: form.delay_days > 0 ? form.delay_days : 1,
      });
      return;
    }
    setForm({
      ...form,
      delay_days: 0,
      delay_minutes: 0,
      send_date: form.send_date || new Date().toISOString().slice(0, 10),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">
            Автоматични имейли и SMS. Кликни стъпка в схемата за редакция.
          </p>
          {note && <p className="mt-1 text-xs text-ink-soft">{note}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Stats-only action: the flow tab shows no counters to refresh. */}
          {viewTab === "list" && (
            <button
              type="button"
              onClick={refreshAll}
              disabled={pending || loadingStats}
              title="Изтегля отчетите от worker-а за всяка изпратена стъпка"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3 text-sm font-medium hover:bg-ink/5 disabled:opacity-60"
            >
              {pending || loadingStats ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span className="sm:inline">Обнови</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openNew("email")}
            disabled={pending || editingId !== null}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-gold-400 px-4 text-sm font-semibold text-forest-900 hover:bg-gold-500 disabled:opacity-60 sm:flex-none"
          >
            <Plus className="h-4 w-4" /> Имейл
          </button>
          <button
            type="button"
            onClick={() => openNew("sms")}
            disabled={pending || editingId !== null}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-green-300 bg-white px-4 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60 sm:flex-none"
          >
            <Plus className="h-4 w-4" /> SMS
          </button>
        </div>
      </div>

      {clipboard && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-forest-400/60 bg-forest-50/60 px-4 py-3">
          <Copy className="h-4 w-4 shrink-0 text-forest-700" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-forest-900">
            Копирано: <strong>{clipboard.name}</strong> - избери „Постави тук“ под
            стъпката, след която да застане, или го постави като нова верига.
          </p>
          <button
            type="button"
            onClick={() => pasteAutomation(null)}
            disabled={pending}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-forest-600 px-4 text-xs font-semibold text-cream hover:bg-forest-700 disabled:opacity-60"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Постави като нова верига
          </button>
          <button
            type="button"
            onClick={() => setClipboard(null)}
            className="inline-flex h-9 items-center rounded-full border border-ink/15 bg-white px-3 text-xs font-medium text-ink-soft hover:bg-ink/5"
          >
            Откажи
          </button>
        </div>
      )}

      {copiedNotice && copiedEmail && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-forest-400/60 bg-forest-50/60 px-4 py-3">
          <ClipboardCopy className="h-4 w-4 shrink-0 text-forest-700" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-forest-900">
            Имейлът <strong>{copiedNotice}</strong> е копиран - темата, текстът с
            бутоните, главният бутон, снимката и прикаченият файл. Постави го в нова
            кампания или в друга автоматизация („Постави“ в съдържанието).
          </p>
          <Link
            href="/admin/campaigns?paste=1"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-forest-600 px-4 text-xs font-semibold text-cream hover:bg-forest-700"
          >
            <Megaphone className="h-3.5 w-3.5" />
            Нова кампания с него
          </Link>
          <button
            type="button"
            onClick={() => setCopiedNotice(null)}
            aria-label="Скрий"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/15 bg-white text-ink-soft hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <TabList
        aria-label="Изглед на автоматизациите"
        active={viewTab}
        onChange={(id) => {
          if (editingId) closeEditor();
          const next = id as "list" | "flow";
          setViewTab(next);
          try {
            window.localStorage.setItem(VIEW_STORAGE_KEY, next);
          } catch {
            /* ignore */
          }
          // First visit to the list tab is what pays for the counters.
          if (next === "list" && statsById === null && !loadingStats) {
            openList();
          }
        }}
        contentId="automations-view-panel"
        tabs={[
          {
            id: "flow",
            label: "Схема",
            icon: <GitBranch className="h-4 w-4" aria-hidden />,
          },
          {
            id: "list",
            label: "Списък",
            icon: <List className="h-4 w-4" aria-hidden />,
          },
        ]}
      />

      {editingId && (
        <WorkspaceEditor
          title={
            editingId === "new" ? "Нова автоматизация" : `Редакция: ${form.name || "…"}`
          }
          subtitle={buildSchedulePreview(
            form,
            triggerMeta?.label ?? form.trigger_event,
            afterAutomationName,
          )}
          badge={
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase",
                form.channel === "sms"
                  ? "bg-sky-100 text-sky-800"
                  : "bg-forest-500/15 text-forest-700",
              )}
            >
              {form.channel}
            </span>
          }
          onClose={requestCloseEditor}
          footer={
            <>
              <button
                type="button"
                onClick={save}
                disabled={pending || !form.name.trim()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-forest-600 px-6 text-sm font-semibold text-cream hover:bg-forest-700 disabled:opacity-60"
              >
                {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                Запази
              </button>
              <button
                type="button"
                onClick={requestCloseEditor}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm font-medium hover:bg-ink/5"
              >
                Отказ
              </button>
              {editingId !== "new" && automations.some((a) => a.id === editingId) && (
                <button
                  type="button"
                  onClick={() => setSendNowFor(automations.find((a) => a.id === editingId)!)}
                  disabled={pending}
                  title="Изпраща запазената версия - запази промените първо"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm font-medium hover:bg-ink/5 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  Изпрати сега
                </button>
              )}
              {editingId !== "new" && (
                <button
                  type="button"
                  onClick={() => duplicateInPlace(automations.find((a) => a.id === editingId)!)}
                  disabled={pending || !automations.some((a) => a.id === editingId)}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm font-medium hover:bg-ink/5 disabled:opacity-60"
                >
                  <Copy className="h-4 w-4" />
                  Дублирай
                </button>
              )}
              {form.channel === "email" && (
                <CopyEmailButton
                  size="md"
                  disabled={pending}
                  build={() => copiedEmailFromAutomation(form)}
                  onCopied={(copied) =>
                    setNote(
                      `Копирано „${copied.name}“ - отвори Кампании → „Нова кампания с него“, или го постави в друга автоматизация.`,
                    )
                  }
                />
              )}
              {form.channel === "email" && (
                <TestEmailSender
                  disabled={pending}
                  content={
                    contentLocale === "en"
                      ? {
                          subject: form.subject_en || form.name,
                          html: form.html_en,
                          cta_label: form.cta_label_en,
                          cta_url: form.cta_url_en,
                          locale: "en",
                          attachment_path: form.attachment_path_en,
                          attachment_filename: form.attachment_filename_en,
                          hero_image_url: form.hero_image_url_en,
                          signature_enabled: form.signature_enabled,
                        }
                      : {
                          subject: form.subject_bg || form.name,
                          html: form.html_bg,
                          cta_label: form.cta_label_bg,
                          cta_url: form.cta_url_bg,
                          locale: "bg",
                          attachment_path: form.attachment_path_bg,
                          attachment_filename: form.attachment_filename_bg,
                          hero_image_url: form.hero_image_url_bg,
                          signature_enabled: form.signature_enabled,
                        }
                  }
                />
              )}
              {form.channel === "sms" && (
                <TestSmsSender
                  disabled={pending}
                  {...(contentLocale === "en" && (form.sms_en.trim() || smsLinks.en.trim())
                    ? { message: form.sms_en, link: smsLinks.en }
                    : form.sms_bg.trim() || smsLinks.bg.trim()
                      ? { message: form.sms_bg, link: smsLinks.bg }
                      : { message: form.sms_en, link: smsLinks.en })}
                />
              )}
              {error && (
                <p className="w-full text-sm text-coral-600 sm:w-auto sm:flex-1">{error}</p>
              )}
              {editingId !== "new" && (
                <button
                  type="button"
                  onClick={() => remove(editingId, form.name || "автоматизация")}
                  disabled={pending}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-coral-200 px-4 text-sm font-medium text-coral-700 hover:bg-coral-50 disabled:opacity-60 sm:ml-auto"
                >
                  <Trash2 className="h-4 w-4" />
                  Изтрий
                </button>
              )}
            </>
          }
        >
          <div className="grid min-w-0 gap-5 xl:grid-cols-12">
            <div className="min-w-0 space-y-5 xl:col-span-4">
            <WorkspacePanel title="Основни настройки">
            <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Име">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Добре дошла - отслабване"
                />
              </Field>
              <Field label="Канал">
                <Select
                  value={form.channel}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      channel: e.target.value as AutomationChannel,
                    })
                  }
                >
                  <option value="email">Имейл</option>
                  <option value="sms">SMS</option>
                </Select>
              </Field>
              <Field label="Събитие" hint={triggerMeta?.hint}>
                <Select
                  value={form.trigger_event}
                  onChange={(e) => {
                    const trigger_event = e.target.value as AutomationTrigger;
                    setForm({
                      ...form,
                      trigger_event,
                      ...(trigger_event === "purchase"
                        ? {
                            subscriber_origins: [...ALL_SUBSCRIBER_ORIGINS],
                            new_subscribers_only: false,
                            trigger_form_id: "",
                            form_answer_conditions: [],
                          }
                        : {}),
                      ...(trigger_event === "form_submit"
                        ? {
                            subscriber_origins: [...ALL_SUBSCRIBER_ORIGINS],
                            new_subscribers_only: false,
                            signup_sources: [],
                            purchase_product_ids: [],
                          }
                        : {}),
                      ...(trigger_event === "segment_entry"
                        ? {
                            subscriber_origins: [...ALL_SUBSCRIBER_ORIGINS],
                            new_subscribers_only: false,
                            signup_sources: [],
                            purchase_product_ids: [],
                            trigger_form_id: "",
                            form_answer_conditions: [],
                          }
                        : {}),
                      ...(trigger_event === "new_subscriber"
                        ? {
                            trigger_form_id: "",
                            form_answer_conditions: [],
                          }
                        : {}),
                    });
                  }}
                >
                  {TRIGGER_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ред">
                <Input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) =>
                    setForm({ ...form, sort_order: Number(e.target.value) || 0 })
                  }
                />
              </Field>
            </div>

            <TogglePair
              label="Статус"
              value={form.enabled}
              onChange={(enabled) => setForm({ ...form, enabled })}
              options={{ trueLabel: "Включена", falseLabel: "Изкл." }}
              disabled={pending}
            />
            </div>
            </WorkspacePanel>

            {form.trigger_event === "purchase" && (
              <WorkspacePanel
                tone="gold"
                title="При покупка на"
                description="Автоматизацията тръгва само след плащане на избраните продукти и наръчници."
              >
                <PurchaseProductPicker
                  products={products}
                  guides={guides}
                  selectedIds={form.purchase_product_ids}
                  onChange={(purchase_product_ids) =>
                    setForm({ ...form, purchase_product_ids })
                  }
                  disabled={pending}
                />
              </WorkspacePanel>
            )}

            {form.trigger_event === "form_submit" && (
              <WorkspacePanel
                tone="violet"
                title="След коя форма"
                description="Имейлът във формата е задължителен. Можеш да добавиш условия по изборни отговори - не по свободен текст."
              >
                <FormTriggerPicker
                  forms={forms}
                  selectedId={form.trigger_form_id}
                  onChange={(trigger_form_id) =>
                    setForm({
                      ...form,
                      trigger_form_id,
                      form_answer_conditions: [],
                    })
                  }
                  disabled={pending}
                />
                <div className="mt-4 border-t border-ink/10 pt-4">
                  <p className="mb-2 text-sm font-semibold text-ink">
                    Условия по отговори
                  </p>
                  <FormAnswerConditionsEditor
                    form={forms.find((f) => f.id === form.trigger_form_id) ?? null}
                    conditions={form.form_answer_conditions}
                    onChange={(form_answer_conditions) =>
                      setForm({ ...form, form_answer_conditions })
                    }
                    disabled={pending}
                  />
                </div>
              </WorkspacePanel>
            )}

            {form.trigger_event === "new_subscriber" && (
              <WorkspacePanel tone="violet" title="Тип на записа">
                <SubscriberOriginPicker
                  selected={form.subscriber_origins}
                  onChange={(subscriber_origins) =>
                    setForm({ ...form, subscriber_origins })
                  }
                  disabled={pending}
                />
              </WorkspacePanel>
            )}
            </div>

            <div className="min-w-0 space-y-5 xl:col-span-8">
            <WorkspacePanel title="Аудитория">
              <p className="mb-3 text-xs leading-relaxed text-ink-soft">
                {form.trigger_event === "segment_entry"
                  ? "Включване е самият тригер - автоматизацията тръгва, когато човекът влезе в тези групи/сегменти за първи път. Изключване спира изпращането."
                  : form.trigger_event === "form_submit"
                    ? "По желание ограничи кой да получи стъпката след формата. Празно включване = всеки, който е попълнил и минава условията по отговори."
                    : "Включване = кой да получи тази стъпка. Изключване = кой никога не трябва да я получи (напр. вече платил). Смяната на група отменя насрочения имейл във воркера - не чака датата на изпращане."}
              </p>
              <div className="grid gap-3">
                <div className="rounded-xl border border-forest-500/25 bg-forest-50/30 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-forest-600" />
                      <p className="text-sm font-semibold text-forest-800">Включване</p>
                    </div>
                    <div className="inline-flex gap-1 rounded-lg border border-ink/15 bg-white p-0.5">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => setForm({ ...form, audience_logic: "any" })}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs font-semibold",
                          form.audience_logic !== "all"
                            ? "bg-forest-600 text-cream"
                            : "text-ink-soft",
                        )}
                      >
                        OR
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => setForm({ ...form, audience_logic: "all" })}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs font-semibold",
                          form.audience_logic === "all"
                            ? "bg-forest-600 text-cream"
                            : "text-ink-soft",
                        )}
                      >
                        AND
                      </button>
                    </div>
                  </div>
                  <AudienceTargetChecklist
                    segments={segments}
                    groups={groups}
                    selectedSegmentKeys={form.segment_keys}
                    selectedGroupIds={form.group_ids}
                    onChangeSegments={(segment_keys) => setForm({ ...form, segment_keys })}
                    onChangeGroups={(group_ids) => setForm({ ...form, group_ids })}
                    disabled={pending}
                    variant="include"
                  />
                </div>

                <div className="rounded-xl border border-coral-500/30 bg-coral-500/5 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <UserMinus className="h-4 w-4 text-coral-600" />
                    <p className="text-sm font-semibold text-coral-800">Изключване</p>
                  </div>
                  <AudienceTargetChecklist
                    segments={segments}
                    groups={groups}
                    selectedSegmentKeys={form.exclude_segment_keys}
                    selectedGroupIds={form.exclude_group_ids}
                    onChangeSegments={(exclude_segment_keys) =>
                      setForm({ ...form, exclude_segment_keys })
                    }
                    onChangeGroups={(exclude_group_ids) =>
                      setForm({ ...form, exclude_group_ids })
                    }
                    disabled={pending}
                    variant="exclude"
                  />
                </div>
              </div>
            </WorkspacePanel>

            {form.trigger_event === "new_subscriber" && (
              <WorkspacePanel tone="sky" title="Само при запис от избран източник">
                <SignupSourcePicker
                  forms={forms}
                  selected={form.signup_sources}
                  onChange={(signup_sources) => setForm({ ...form, signup_sources })}
                  disabled={pending}
                />
              </WorkspacePanel>
            )}

            <WorkspacePanel tone="forest" title="Кога тръгва">
            <div className="space-y-4">
              <Field
                label="След коя стъпка"
                hint="Празно = стартира от събитието. С избор = чака предишната."
              >
                <Select
                  value={form.after_automation_id}
                  onChange={(e) => {
                    const after_automation_id = e.target.value;
                    setForm({
                      ...form,
                      after_automation_id,
                      delay_minutes:
                        after_automation_id && form.delay_minutes === 0
                          ? 15
                          : after_automation_id
                            ? form.delay_minutes
                            : 0,
                    });
                  }}
                >
                  <option value="">- Директно от събитието -</option>
                  {otherAutomations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.enabled ? "" : " (изкл.)"}
                    </option>
                  ))}
                </Select>
              </Field>

              <div>
                <p className="mb-2 text-sm font-medium text-ink">Кога</p>
                <div className="inline-flex flex-wrap gap-1 rounded-xl border border-ink/15 bg-white p-1">
                  {(
                    [
                      ["immediate", form.after_automation_id ? "След предишната" : "Веднага"],
                      ["delay", "След дни"],
                      ["fixed", "На дата"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setScheduleMode(mode)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
                        scheduleMode === mode
                          ? "bg-forest-600 text-cream shadow-sm"
                          : "text-ink-soft hover:bg-ink/5",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {scheduleMode === "immediate" && form.after_automation_id ? (
                <Field
                  label="Минути след предишната"
                  hint="Напр. 15 - за да не тръгнат два имейла едновременно."
                >
                  <Input
                    type="number"
                    min={0}
                    step={5}
                    value={form.delay_minutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        delay_minutes: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </Field>
              ) : null}

              {scheduleMode === "delay" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Дни">
                    <Input
                      type="number"
                      min={1}
                      value={form.delay_days}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          delay_days: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                    />
                  </Field>
                  <Field label="Час (София)">
                    <Input
                      type="time"
                      value={form.send_time}
                      onChange={(e) =>
                        setForm({ ...form, send_time: e.target.value || "09:00" })
                      }
                    />
                  </Field>
                </div>
              )}

              {scheduleMode === "fixed" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Дата">
                    <Input
                      type="date"
                      value={form.send_date}
                      onChange={(e) =>
                        setForm({ ...form, send_date: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Час (София)">
                    <Input
                      type="time"
                      value={form.send_time}
                      onChange={(e) =>
                        setForm({ ...form, send_time: e.target.value || "09:00" })
                      }
                    />
                  </Field>
                </div>
              )}

              <p className="rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                {buildSchedulePreview(
                  form,
                  triggerMeta?.label ?? form.trigger_event,
                  afterAutomationName,
                )}
              </p>
            </div>
            </WorkspacePanel>
            </div>

            <div className="min-w-0 space-y-5 xl:col-span-12">
            {form.channel === "email" ? (
              <WorkspacePanel title="Съдържание на имейла">
              <div className="space-y-3">
                {copiedEmail && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-forest-400/60 bg-forest-50/60 px-3 py-2">
                    <PasteEmailButton
                      copied={copiedEmail}
                      onPaste={pasteEmailIntoForm}
                      disabled={pending}
                    />
                    <p className="min-w-0 flex-1 text-xs text-forest-900">
                      {copiedEmail.bg && copiedEmail.en
                        ? "Попълва BG и EN версията."
                        : `Попълва ${contentLocale === "en" ? "English" : "Български"} таба.`}
                    </p>
                  </div>
                )}
                <div className="inline-flex w-full gap-1 rounded-xl border border-ink/15 bg-cream-2/40 p-1 sm:w-auto">
                  {(
                    [
                      ["bg", "Български"],
                      ["en", "English"],
                    ] as const
                  ).map(([loc, label]) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setContentLocale(loc)}
                      className={cn(
                        "flex-1 rounded-lg px-3 py-2 text-sm font-semibold sm:flex-none",
                        contentLocale === loc
                          ? "bg-forest-600 text-cream"
                          : "text-ink-soft hover:bg-white",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={form.signature_enabled}
                    onChange={(e) =>
                      setForm({ ...form, signature_enabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-ink/20 text-coral-500 focus:ring-coral-500"
                  />
                  <span className="text-sm font-medium text-ink">
                    Включи личния подпис в края на имейла
                  </span>
                </label>

                {contentLocale === "bg" ? (
                  <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                  <div className="min-w-0 space-y-3">
                    <Field label="Тема" hint="Може и с {{first_name}}, {{last_name}}, {{name}} - напр. „{{first_name}}, имаме нещо за теб“.">
                      <Input
                        value={form.subject_bg}
                        onChange={(e) =>
                          setForm({ ...form, subject_bg: e.target.value })
                        }
                      />
                    </Field>
                    <EmailBuilder
                      value={form.html_bg}
                      onChange={(html_bg) => setForm({ ...form, html_bg })}
                      locale="bg"
                      products={products}
                      guides={guides}
                      forms={forms}
                      heroImageUrl={form.hero_image_url_bg}
                      onHeroImageChange={(hero_image_url_bg) =>
                        setForm({ ...form, hero_image_url_bg })
                      }
                      attachmentPath={form.attachment_path_bg}
                      attachmentFilename={form.attachment_filename_bg}
                      onAttachmentChange={(attachment_path_bg, attachment_filename_bg) =>
                        setForm({ ...form, attachment_path_bg, attachment_filename_bg })
                      }
                      disabled={pending}
                    />
                    <Field
                      label="Главен бутон в края (текст)"
                      hint="По избор - под съдържанието. Допълнителни бутони: „Бутон“ над текста."
                    >
                      <Input
                        value={form.cta_label_bg}
                        onChange={(e) =>
                          setForm({ ...form, cta_label_bg: e.target.value })
                        }
                        placeholder="Виж събитията"
                      />
                    </Field>
                    <Field label="Главен бутон в края (линк)">
                      <Input
                        value={form.cta_url_bg}
                        onChange={(e) =>
                          setForm({ ...form, cta_url_bg: e.target.value })
                        }
                        placeholder="/bg#events"
                      />
                    </Field>
                  </div>
                  <div className="min-w-0">
                    <div className="xl:sticky xl:top-4 xl:h-[calc(var(--workspace-body-height,100dvh)-2rem)]">
                      <EmailTemplatePreview
                        subject={form.subject_bg || form.name}
                        bodyHtml={form.html_bg}
                        ctaLabel={form.cta_label_bg}
                        ctaUrl={form.cta_url_bg}
                        locale="bg"
                        products={products}
                        guides={guides}
                        forms={forms}
                        heroImageUrl={form.hero_image_url_bg}
                        height="fill"
                        className="h-[40rem] xl:h-full"
                      />
                    </div>
                  </div>
                  </div>
                ) : (
                  <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                  <div className="min-w-0 space-y-3">
                    <Field label="Subject" hint="Merge tags work here too: {{first_name}}, {{last_name}}, {{name}}.">
                      <Input
                        value={form.subject_en}
                        onChange={(e) =>
                          setForm({ ...form, subject_en: e.target.value })
                        }
                      />
                    </Field>
                    <EmailBuilder
                      value={form.html_en}
                      onChange={(html_en) => setForm({ ...form, html_en })}
                      locale="en"
                      title="Email content"
                      products={products}
                      guides={guides}
                      forms={forms}
                      heroImageUrl={form.hero_image_url_en}
                      onHeroImageChange={(hero_image_url_en) =>
                        setForm({ ...form, hero_image_url_en })
                      }
                      attachmentPath={form.attachment_path_en}
                      attachmentFilename={form.attachment_filename_en}
                      onAttachmentChange={(attachment_path_en, attachment_filename_en) =>
                        setForm({ ...form, attachment_path_en, attachment_filename_en })
                      }
                      disabled={pending}
                    />
                    <Field
                      label="Main end button (text)"
                      hint="Optional - below the body. Extra buttons: use “Бутон” above the text."
                    >
                      <Input
                        value={form.cta_label_en}
                        onChange={(e) =>
                          setForm({ ...form, cta_label_en: e.target.value })
                        }
                        placeholder="See the programs"
                      />
                    </Field>
                    <Field label="Main end button (link)">
                      <Input
                        value={form.cta_url_en}
                        onChange={(e) =>
                          setForm({ ...form, cta_url_en: e.target.value })
                        }
                        placeholder="/en#events"
                      />
                    </Field>
                  </div>
                  <div className="min-w-0">
                    <div className="xl:sticky xl:top-4 xl:h-[calc(var(--workspace-body-height,100dvh)-2rem)]">
                      <EmailTemplatePreview
                        subject={form.subject_en || form.name}
                        bodyHtml={form.html_en}
                        ctaLabel={form.cta_label_en}
                        ctaUrl={form.cta_url_en}
                        locale="en"
                        products={products}
                        guides={guides}
                        forms={forms}
                        heroImageUrl={form.hero_image_url_en}
                        height="fill"
                        className="h-[40rem] xl:h-full"
                      />
                    </div>
                  </div>
                  </div>
                )}
              </div>
              </WorkspacePanel>
            ) : (
              <WorkspacePanel title="Съдържание на SMS-а">
              <div className="grid gap-5 sm:grid-cols-2">
                <SmsComposeFields
                  message={form.sms_bg}
                  link={smsLinks.bg}
                  onMessageChange={(sms_bg) => setForm({ ...form, sms_bg })}
                  onLinkChange={(bg) => setSmsLinks({ ...smsLinks, bg })}
                  messageLabel="SMS - BG"
                />
                <SmsComposeFields
                  message={form.sms_en}
                  link={smsLinks.en}
                  onMessageChange={(sms_en) => setForm({ ...form, sms_en })}
                  onLinkChange={(en) => setSmsLinks({ ...smsLinks, en })}
                  messageLabel="SMS - EN"
                  messageHint="EN версията е по избор."
                />
              </div>
              </WorkspacePanel>
            )}
            </div>
          </div>
        </WorkspaceEditor>
      )}

      <div id="automations-view-panel" className="min-w-0 overflow-x-auto">
      {viewTab === "flow" ? (
        <Card title="Схема" className="min-w-0">
          <AutomationFlowView
            automations={automations}
            groups={groups}
            segments={segments}
            forms={forms}
            selectedId={editingId !== "new" ? editingId : null}
            onSelectAutomation={openEditFromFlow}
            onAddAfterAutomation={openNewAfter}
            onDeleteAutomation={(a) => remove(a.id, a.name)}
            onCopyAutomation={copyAutomation}
            onPasteAfterAutomation={pasteAutomation}
            onSendNowAutomation={setSendNowFor}
            onPreviewAutomation={setPreviewFor}
            copiedId={clipboard?.id ?? null}
            copiedName={clipboard?.name ?? null}
          />
        </Card>
      ) : (
      <div className="space-y-3">
        {loadingStats && statsById === null && (
          <p className="flex items-center gap-2 text-xs text-ink-soft">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Зареждам статистиките…
          </p>
        )}
        {emailTotals && emailTotals.sent + emailTotals.scheduled > 0 && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <SummaryTile
                label="Изпратени имейли"
                value={emailTotals.sent}
                sub={
                  emailTotals.scheduled > 0
                    ? `+ ${emailTotals.scheduled} насрочени`
                    : "от всички автоматизации"
                }
              />
              <SummaryTile
                label="Отворили"
                value={`${pct(emailTotals.opened, emailTotals.sent)}%`}
                sub={`${emailTotals.opened} от ${emailTotals.sent}`}
              />
              <SummaryTile
                label="Кликнали"
                value={`${pct(emailTotals.clickers, emailTotals.sent)}%`}
                sub={`${emailTotals.clickers} човека`}
              />
              <SummaryTile
                label="Доставени"
                value={`${pct(emailTotals.delivered, emailTotals.sent)}%`}
                sub={
                  emailTotals.bounced > 0
                    ? `${emailTotals.bounced} върнати`
                    : `${emailTotals.delivered} от ${emailTotals.sent}`
                }
              />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-ink-soft">
              {syncingAll ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Обновявам отварянията от worker-а - числата се попълват сами…
                </>
              ) : syncedAt ? (
                <>
                  Отварянията са обновени в{" "}
                  {syncedAt.toLocaleTimeString("bg-BG", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  . Кликни число на някоя автоматизация, за да видиш кои са хората.
                </>
              ) : (
                "Кликни число на някоя автоматизация, за да видиш кои са хората."
              )}
            </p>
          </div>
        )}
        {automations.length === 0 ? (
          <div className="rounded-2xl border border-ink/10 bg-white p-8 text-center">
            <p className="text-sm text-ink-soft">
              Няма автоматизации. Създай welcome имейл, SMS по група или серия след
              покупка.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => openNew("email")}
                disabled={pending || editingId !== null}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-gold-400 px-6 font-semibold text-forest-900 hover:bg-gold-500 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" /> Нова имейл автоматизация
              </button>
              <button
                type="button"
                onClick={() => openNew("sms")}
                disabled={pending || editingId !== null}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-green-300 px-6 font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" /> Нова SMS автоматизация
              </button>
            </div>
          </div>
        ) : (
          (() => {
            const flat = flattenAutomationsForDisplay(automations);
            let lastTrigger: AutomationTrigger | null = null;
            return flat.map(({ automation: a, depth, pathLabel, parentName, trigger }) => {
            const showHeader = trigger !== lastTrigger;
            if (showHeader) lastTrigger = trigger;
            const rate = openRate(a);
            const deliveryRate = pct(a.delivered_count, a.sent_count);
            const clickRate = pct(a.unique_clickers_count, a.sent_count);
            const audienceLine = formatAutomationAudienceLine(a, groups, segments);
            const signupSourcesLine =
              a.trigger_event === "new_subscriber"
                ? formatSignupSourcesLine(a.signup_sources ?? [], forms)
                : null;
            const selectedForm = forms.find((f) => f.id === a.trigger_form_id);
            const formConditionsLine =
              a.trigger_event === "form_submit"
                ? formatFormAnswerConditionsLine(
                    a.form_answer_conditions,
                    selectedForm?.fields,
                  )
                : null;
            const formNameLine =
              a.trigger_event === "form_submit"
                ? `форма: ${selectedForm?.title_bg || selectedForm?.name || "-"}`
                : null;
            const rowBusy = busyId === a.id && pending;
            const isExpanded = expandedId === a.id;
            const activeFilter = isExpanded ? reportFilter : null;
            const hasDeliveries =
              a.sent_count + a.scheduled_count + a.failed_count > 0;
            const hasEmailBody =
              a.channel === "email" && Boolean(a.html_bg?.trim() || a.html_en?.trim());
            const canResend =
              a.channel === "email" &&
              a.sent_count > 0 &&
              a.not_opened_count > 0;
            return (
            <div key={a.id} className="space-y-3">
              {showHeader && (
                <div className="flex items-center gap-2 border-b border-ink/10 pb-2 pt-2 first:pt-0">
                  <GitBranch className="h-4 w-4 text-forest-600" aria-hidden />
                  <h3 className="font-display text-base font-semibold text-ink">
                    {TRIGGER_SECTION_LABELS[trigger]}
                  </h3>
                </div>
              )}
            <div
              className={cn(
                "rounded-2xl border border-ink/10 bg-white p-5",
                depth > 0 && "ml-4 border-l-2 border-l-forest-200 sm:ml-8",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      {pathLabel}
                    </span>
                    <h3 className="font-display text-lg font-semibold">{a.name}</h3>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-medium",
                        a.enabled
                          ? "bg-forest-500/15 text-forest-600"
                          : "bg-ink/10 text-ink-soft",
                      )}
                    >
                      {a.enabled ? "Enabled" : "Disabled"}
                    </span>
                    <span className="rounded-full bg-ink/10 px-2.5 py-0.5 text-xs uppercase text-ink-soft">
                      {a.channel}
                    </span>
                  </div>
                  {parentName && (
                    <p className="mt-1 text-xs text-ink-soft">
                      ↳ след „<span className="font-medium text-slate-700">{parentName}</span>“
                    </p>
                  )}
                  <p className="mt-1 text-sm text-ink-soft">
                    {triggerSummary(a)}
                    {formNameLine && ` · ${formNameLine}`}
                    {formConditionsLine && ` · ${formConditionsLine}`}
                    {audienceLine && ` · ${audienceLine}`}
                    {signupSourcesLine && ` · източник: ${signupSourcesLine}`}
                    {a.trigger_event === "new_subscriber" &&
                      ` · ${audienceSummary(a)}`}
                  </p>
                  <p className="mt-1 text-sm font-medium text-forest-700">
                    {scheduleSummary(a, automations)}
                  </p>
                  {a.last_synced_at && (
                    <p className="mt-0.5 text-xs text-ink-soft/70">
                      Stats synced {formatDate(a.last_synced_at, "en")}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {/* The flow tab has this under every step; without it here,
                      someone who works from the list finds no way to add one. */}
                  <button
                    type="button"
                    onClick={() => openNewAfter(a, true)}
                    disabled={pending}
                    title="Нова стъпка след тази, със същия тригър и аудитория. Създава се изключена."
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-forest-400/50 px-2.5 text-xs font-semibold text-forest-700 hover:border-forest-500 hover:bg-forest-50 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Следваща стъпка
                  </button>
                  <button
                    type="button"
                    onClick={() => syncOne(a.id)}
                    disabled={
                      pending ||
                      loadingStats ||
                      a.sent_count + a.scheduled_count === 0
                    }
                    title="Sync stats from worker"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5 disabled:opacity-40"
                  >
                    {rowBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEnabled(a)}
                    disabled={pending}
                    title={a.enabled ? "Disable automation" : "Enable automation"}
                    className={cn(
                      "inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold",
                      a.enabled
                        ? "bg-forest-500/15 text-forest-700 hover:bg-forest-500/25"
                        : "bg-ink/10 text-ink-soft hover:bg-ink/15",
                    )}
                  >
                    {a.enabled ? "Enabled" : "Disabled"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendNowFor(a)}
                    disabled={pending}
                    title="Изпрати сега до конкретни хора, група или всички"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-forest-700 hover:bg-forest-500/10 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateInPlace(a)}
                    disabled={pending}
                    title="Дублирай автоматизацията"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5 disabled:opacity-40"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => copyAutomation(a)}
                    disabled={pending}
                    title="Копирай, за да го поставиш на друго място"
                    className={cn(
                      "inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-ink/5 disabled:opacity-40",
                      clipboard?.id === a.id ? "text-forest-700" : "text-ink-soft",
                    )}
                  >
                    <ClipboardCopy className="h-4 w-4" />
                  </button>
                  {clipboard && (
                    <button
                      type="button"
                      onClick={() => pasteAutomation(a)}
                      disabled={pending}
                      title={`Постави „${clipboard.name}“ след тази стъпка`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-forest-700 hover:bg-forest-500/10 disabled:opacity-40"
                    >
                      <ClipboardPaste className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => openEdit(a)}
                    disabled={pending}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => remove(a.id, a.name)}
                    disabled={pending}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-coral-500/10 hover:text-coral-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {(a.sent_count > 0 || a.scheduled_count > 0 || a.failed_count > 0) && (
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-ink/10 pt-4">
                  <Metric
                    label="Изпратени"
                    value={a.sent_count}
                    onClick={() => void openRecipients(a.id, "sent")}
                    active={activeFilter === "sent"}
                  />
                  {a.scheduled_count > 0 && (
                    <Metric
                      label="Насрочени"
                      value={a.scheduled_count}
                      tone="warn"
                      onClick={() => void openRecipients(a.id, "scheduled")}
                      active={activeFilter === "scheduled"}
                    />
                  )}
                  {a.channel === "email" && (
                    <>
                      <Metric
                        label="Доставени"
                        value={
                          <span>
                            {a.delivered_count}
                            {a.sent_count > 0 && (
                              <span className="ml-1 text-xs font-normal text-ink-soft/60">
                                {deliveryRate}%
                              </span>
                            )}
                          </span>
                        }
                        tone="good"
                        onClick={() => void openRecipients(a.id, "delivered")}
                        active={activeFilter === "delivered"}
                      />
                      <Metric
                        label="Отворили"
                        value={
                          <span>
                            {a.opened_count}
                            {a.sent_count > 0 && (
                              <span className="ml-1 text-xs font-normal text-ink-soft/60">
                                {rate}%
                              </span>
                            )}
                          </span>
                        }
                        tone="good"
                        onClick={() => void openRecipients(a.id, "opened")}
                        active={activeFilter === "opened"}
                      />
                      <Metric
                        label="Неотворили"
                        value={a.not_opened_count}
                        tone="muted"
                        onClick={() => void openRecipients(a.id, "not_opened")}
                        active={activeFilter === "not_opened"}
                      />
                      <Metric
                        label="Кликнали"
                        value={
                          <span>
                            {a.unique_clickers_count}
                            {a.sent_count > 0 && (
                              <span className="ml-1 text-xs font-normal text-ink-soft/60">
                                {clickRate}%
                              </span>
                            )}
                          </span>
                        }
                        tone={a.unique_clickers_count > 0 ? "good" : "muted"}
                        onClick={() => void openRecipients(a.id, "clicked")}
                        active={activeFilter === "clicked"}
                      />
                      {(a.total_clicks ?? 0) > 0 && (
                        <Metric label="Кликове общо" value={a.total_clicks} tone="good" />
                      )}
                    </>
                  )}
                  {a.bounced_count > 0 && (
                    <Metric
                      label="Върнати"
                      value={a.bounced_count}
                      tone="bad"
                      onClick={() => void openRecipients(a.id, "bounced")}
                      active={activeFilter === "bounced"}
                    />
                  )}
                  {a.failed_count > 0 && (
                    <Metric
                      label="Грешки"
                      value={a.failed_count}
                      tone="bad"
                      onClick={() => void openRecipients(a.id, "failed")}
                      active={activeFilter === "failed"}
                    />
                  )}
                  {a.channel === "email" && a.sent_count > 0 && (
                    <div className="ml-auto flex min-w-[120px] flex-1 items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
                        <div
                          className="h-full rounded-full bg-forest-500 transition-all"
                          style={{ width: `${rate}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(hasDeliveries || hasEmailBody) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {hasDeliveries && (
                    <button
                      type="button"
                      onClick={() => toggleDeliveries(a.id)}
                      aria-expanded={isExpanded}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                        isExpanded
                          ? "bg-forest-600 text-cream hover:bg-forest-700"
                          : "bg-forest-500/10 text-forest-700 hover:bg-forest-500/20",
                      )}
                    >
                      <Users className="h-3.5 w-3.5" />
                      {isExpanded ? "Скрий получателите" : "Получатели - кой получи, отвори, кликна"}
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {hasEmailBody && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewFor(a)}
                        title="Виж как изглежда имейлът, без да отваряш редактора"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 text-xs font-semibold text-ink-soft hover:bg-ink/5"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Преглед
                      </button>
                      <CopyEmailButton
                        build={() => copiedEmailFromAutomation(a)}
                        onCopied={emailCopiedFromList}
                        disabled={pending}
                      />
                      <button
                        type="button"
                        onClick={() => campaignFromAutomation(a)}
                        disabled={pending}
                        title="Отваря нова кампания, попълнена с този имейл - избираш само аудитория и кога"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 text-xs font-semibold text-ink-soft hover:bg-ink/5 disabled:opacity-50"
                      >
                        <Megaphone className="h-3.5 w-3.5" />
                        Кампания от него
                      </button>
                    </>
                  )}
                </div>
              )}

              {isExpanded && (
                loadingReport ? (
                  <p className="mt-4 flex items-center gap-2 rounded-2xl bg-cream-2/40 p-4 text-sm text-ink-soft">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Зареждам получателите…
                  </p>
                ) : report ? (
                  <AutomationReportPanel
                    report={report}
                    automationName={a.name}
                    filter={reportFilter}
                    onFilterChange={setReportFilter}
                    syncing={syncingReport}
                  />
                ) : (
                  <p className="mt-4 rounded-2xl bg-cream-2/40 p-4 text-sm text-ink-soft">
                    Статистиката не можа да се зареди.
                  </p>
                )
              )}

              {canResend && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-cream-2/50 px-4 py-3">
                  <p className="text-sm text-ink-soft">
                    <MailOpen className="mr-1.5 inline h-4 w-4 text-coral-500" />
                    <strong>{a.not_opened_count}</strong> valid{" "}
                    {a.not_opened_count === 1 ? "address hasn't" : "addresses haven't"}{" "}
                    opened yet
                    {a.bounced_count > 0 && (
                      <> · {a.bounced_count} bounced (excluded)</>
                    )}
                    . Resend creates a one-off campaign under Campaigns.
                  </p>
                  <button
                    type="button"
                    onClick={() => resend(a)}
                    disabled={pending}
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-coral-500 px-4 text-sm font-semibold text-white hover:bg-coral-600 disabled:opacity-60"
                  >
                    {rowBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Resend to non-openers
                  </button>
                </div>
              )}
            </div>
            </div>
            );
          });
          })()
        )}
      </div>
      )}
      </div>
      {previewFor && (
        <AutomationPreviewDialog
          automation={previewFor}
          products={products}
          guides={guides}
          forms={forms}
          onClose={() => setPreviewFor(null)}
        />
      )}
      {sendNowFor && (
        <AutomationSendNowDialog
          automation={sendNowFor}
          segments={segments}
          groups={groups}
          hasNextSteps={automations.some((x) => x.after_automation_id === sendNowFor.id)}
          onClose={() => setSendNowFor(null)}
          onSent={() => {
            if (statsById) void loadStats();
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
