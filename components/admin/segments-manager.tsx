"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Merge, Pencil, Plus, Trash2, X } from "lucide-react";
import type { Segment, SegmentGroup } from "@/lib/supabase/types";
import type { AudienceCount } from "@/lib/segments/hierarchy";
import {
  createSegment,
  deleteSegment,
  mergeSegments,
  updateSegment,
} from "@/app/(admin)/admin/actions";
import { Field, Input, Card, Select } from "@/components/admin/fields";
import { AudienceCountBadge } from "@/components/admin/audience-count-badge";

export function SegmentsManager({
  segments,
  groups,
  countBySegmentKey,
}: {
  segments: Segment[];
  groups: SegmentGroup[];
  countBySegmentKey: Record<string, AudienceCount>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    id: string;
    name: string;
    description: string;
  } | null>(null);
  const [form, setForm] = useState({
    key: "",
    name: "",
    description: "",
    group_id: "",
  });
  const [merging, setMerging] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [mergeTarget, setMergeTarget] = useState<{
    mode: "new" | "existing";
    name: string;
    key: string;
    rename: string;
    group_id: string;
  }>({ mode: "new", name: "", key: "", rename: "", group_id: "" });
  const [notice, setNotice] = useState<string | null>(null);

  const groupNameById = useMemo(
    () => new Map(groups.map((group) => [group.id, group.name])),
    [groups],
  );

  const sortedSegments = useMemo(
    () =>
      [...segments.filter((s) => s.key !== "all")].sort((a, b) =>
        a.name.localeCompare(b.name, "bg"),
      ),
    [segments],
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createSegment({
        key: form.key || form.name,
        name: form.name,
        description: form.description || undefined,
        group_id: form.group_id || null,
      });
      if (!res.ok) {
        setError(res.message || "Грешка");
        return;
      }
      setForm({ key: "", name: "", description: "", group_id: "" });
      router.refresh();
    });
  }

  function remove(id: string, name: string) {
    if (
      !confirm(
        `Изтриване на група „${name}"? Таговете при абонатите не се премахват автоматично.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      await deleteSegment(id);
      router.refresh();
    });
  }

  function saveEdit() {
    if (!editing) return;
    const target = editing;
    if (!target.name.trim()) {
      setError("Името на групата не може да е празно.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await updateSegment({
        id: target.id,
        name: target.name,
        description: target.description,
      });
      if (!res.ok) {
        setError(res.message || "Грешка при запис на групата");
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  const nameByKey = useMemo(
    () => new Map(segments.map((segment) => [segment.key, segment.name])),
    [segments],
  );
  const mergeSources = selected.filter(
    (key) => !(mergeTarget.mode === "existing" && key === mergeTarget.key),
  );
  const mergeTargetName =
    mergeTarget.mode === "new"
      ? mergeTarget.name.trim()
      : mergeTarget.rename.trim() || nameByKey.get(mergeTarget.key) || "";
  const mergeReady =
    mergeSources.length > 0 &&
    (mergeTarget.mode === "new" ? Boolean(mergeTarget.name.trim()) : Boolean(mergeTarget.key));

  function closeMerge() {
    setMerging(false);
    setSelected([]);
    setMergeTarget({ mode: "new", name: "", key: "", rename: "", group_id: "" });
  }

  function toggleSelected(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function runMerge() {
    if (!mergeReady) return;
    const names = mergeSources.map((key) => `„${nameByKey.get(key) ?? key}“`).join(", ");
    if (
      !confirm(
        `Да сляя ${names} в „${mergeTargetName}“?\n\n` +
          "Хората, кампаниите, автоматизациите, формите, продуктите и импортът от Launchify минават в общата група, а слетите групи се изтриват. Нищо не се изпраща. Това не се връща.",
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await mergeSegments({
        source_keys: mergeSources,
        target_key: mergeTarget.mode === "existing" ? mergeTarget.key : null,
        new_name:
          mergeTarget.mode === "new" ? mergeTarget.name : mergeTarget.rename.trim() || null,
        group_id: mergeTarget.mode === "new" ? mergeTarget.group_id || null : null,
      });
      if (!res.ok) {
        setError(res.message || "Сливането не успя.");
        return;
      }
      setNotice(res.message ?? "Групите са слети.");
      closeMerge();
      router.refresh();
    });
  }

  function changeGroup(id: string, groupId: string | null) {
    startTransition(async () => {
      const res = await updateSegment({ id, group_id: groupId });
      if (!res.ok) setError(res.message || "Грешка при промяна на сегмент");
      else router.refresh();
    });
  }

  return (
    <Card title="Групи">
      <p className="mb-4 text-sm text-ink-soft">
        Групите са тагове върху абоната (форма, покупка, ръчно). При безплатното
        меню: колоната <strong className="text-slate-800">Интерес</strong> =
        „Безплатно меню“; колоната{" "}
        <strong className="text-slate-800">Групи</strong> = отговорът (диабет /
        ИР / отслабване). Сегментът само обединява групи.
      </p>

      <form onSubmit={submit} className="mb-6 grid gap-4 md:grid-cols-5">
        <Field label="Име">
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Диабет"
            required
          />
        </Field>
        <Field label="Ключ (по избор)" hint="Автоматично от името, ако е празно.">
          <Input
            value={form.key}
            onChange={(e) => setForm({ ...form, key: e.target.value })}
            placeholder="diabet"
          />
        </Field>
        <Field label="Сегмент">
          <Select
            value={form.group_id}
            onChange={(e) => setForm({ ...form, group_id: e.target.value })}
          >
            <option value="">- Без сегмент -</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Описание">
          <Input
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="По избор"
          />
        </Field>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={pending || !form.name}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-forest-600 px-5 text-sm font-semibold text-cream hover:bg-forest-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Добави група
          </button>
        </div>
      </form>
      {error && <p className="mb-4 text-sm text-coral-600">{error}</p>}
      {notice && <p className="mb-4 text-sm text-forest-700">{notice}</p>}

      {merging ? (
        <div className="mb-4 space-y-4 rounded-xl border border-forest-600/30 bg-forest-600/5 p-4">
          <div>
            <p className="font-semibold">Сливане на групи</p>
            <p className="text-sm text-ink-soft">
              Отметни в списъка групите, които да станат една
              {selected.length > 0 ? ` (избрани: ${selected.length})` : ""}. Хората,
              кампаниите, автоматизациите, формите, продуктите и импортът от Launchify
              минават в общата група, а слетите групи се изтриват. Нищо не се изпраща.
            </p>
          </div>

          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="merge-target"
                checked={mergeTarget.mode === "new"}
                onChange={() => setMergeTarget({ ...mergeTarget, mode: "new" })}
              />
              В нова група
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="merge-target"
                checked={mergeTarget.mode === "existing"}
                onChange={() => setMergeTarget({ ...mergeTarget, mode: "existing" })}
              />
              В съществуваща група
            </label>
          </div>

          {mergeTarget.mode === "new" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Име на новата група">
                <Input
                  value={mergeTarget.name}
                  onChange={(e) => setMergeTarget({ ...mergeTarget, name: e.target.value })}
                  placeholder="Active sitting - всички"
                />
              </Field>
              <Field label="Сегмент" hint="По подразбиране: сегментът на първата отметната група.">
                <Select
                  value={mergeTarget.group_id}
                  onChange={(e) => setMergeTarget({ ...mergeTarget, group_id: e.target.value })}
                >
                  <option value="">Като слетите групи</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Обща група">
                <Select
                  value={mergeTarget.key}
                  onChange={(e) => setMergeTarget({ ...mergeTarget, key: e.target.value })}
                >
                  <option value="">- Избери група -</option>
                  {sortedSegments.map((segment) => (
                    <option key={segment.id} value={segment.key}>
                      {segment.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ново име (по избор)">
                <Input
                  value={mergeTarget.rename}
                  onChange={(e) => setMergeTarget({ ...mergeTarget, rename: e.target.value })}
                  placeholder={nameByKey.get(mergeTarget.key) ?? "Остава същото"}
                />
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={runMerge}
              disabled={pending || !mergeReady}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-forest-600 px-5 text-sm font-semibold text-cream hover:bg-forest-700 disabled:opacity-60"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Merge className="h-4 w-4" />}
              {mergeSources.length > 0
                ? `Слей ${mergeSources.length} ${mergeSources.length === 1 ? "група" : "групи"}`
                : "Слей"}
            </button>
            <button
              type="button"
              onClick={closeMerge}
              disabled={pending}
              className="inline-flex h-10 items-center justify-center rounded-full px-4 text-sm text-ink-soft hover:bg-ink/5"
            >
              Откажи
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setEditing(null);
              setMerging(true);
            }}
            disabled={pending || sortedSegments.length < 2}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/10 px-4 text-sm font-medium text-ink hover:bg-ink/5 disabled:opacity-40"
          >
            <Merge className="h-4 w-4" />
            Слей групи
          </button>
        </div>
      )}

      <div className="divide-y divide-ink/5 rounded-xl border border-ink/10">
        {sortedSegments.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-soft">Няма групи.</p>
        ) : (
          sortedSegments.map((segment) => (
            <div
              key={segment.id}
              className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
            >
              {merging && (
                <input
                  type="checkbox"
                  checked={selected.includes(segment.key)}
                  onChange={() => toggleSelected(segment.key)}
                  disabled={pending || segment.key === "en"}
                  aria-label={`Слей ${segment.name}`}
                  className="h-4 w-4 shrink-0"
                />
              )}
              {editing?.id === segment.id ? (
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-center">
                  <Input
                    value={editing.name}
                    autoFocus
                    disabled={pending}
                    aria-label="Име на групата"
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveEdit();
                      if (e.key === "Escape") setEditing(null);
                    }}
                    className="!h-10 !py-2"
                  />
                  <Input
                    value={editing.description}
                    disabled={pending}
                    placeholder="Описание (по избор)"
                    aria-label="Описание на групата"
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveEdit();
                      if (e.key === "Escape") setEditing(null);
                    }}
                    className="!h-10 !py-2"
                  />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={saveEdit}
                      disabled={pending}
                      aria-label="Запази групата"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-forest-600 text-cream hover:bg-forest-700 disabled:opacity-60"
                    >
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      disabled={pending}
                      aria-label="Откажи"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-xs text-ink-soft sm:col-span-3">
                    Ключът <code>{segment.key}</code> не се променя - хората, кампаниите и
                    автоматизациите остават свързани.
                  </p>
                </div>
              ) : (
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  {segment.name}
                  <AudienceCountBadge count={countBySegmentKey[segment.key]} />
                </p>
                <p className="text-xs text-ink-soft">
                  <code>{segment.key}</code>
                  {segment.group_id
                    ? ` · сегмент: ${groupNameById.get(segment.group_id) ?? "-"}`
                    : " · без сегмент"}
                  {segment.description ? ` · ${segment.description}` : ""}
                </p>
              </div>
              )}
              <div className={`flex shrink-0 items-center gap-2 ${merging ? "hidden" : ""}`}>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      id: segment.id,
                      name: segment.name,
                      description: segment.description ?? "",
                    })
                  }
                  disabled={pending || editing?.id === segment.id}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5 hover:text-ink disabled:opacity-40"
                  aria-label={`Преименувай ${segment.name}`}
                  title="Преименувай / описание"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <Select
                  value={segment.group_id ?? ""}
                  onChange={(e) => changeGroup(segment.id, e.target.value || null)}
                  disabled={pending}
                  className="!h-9 !min-h-9 !w-auto !min-w-[9.5rem] !rounded-lg !px-3 !py-0 text-xs leading-none"
                >
                  <option value="">Без сегмент</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  onClick={() => remove(segment.id, segment.name)}
                  disabled={pending}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-coral-500/10 hover:text-coral-600 disabled:opacity-40"
                  aria-label={`Изтрий ${segment.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
