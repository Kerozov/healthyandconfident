"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import type { SegmentGroup } from "@/lib/supabase/types";
import {
  flattenGroupTreeWithDepth,
  getDescendantGroupIds,
  getSegmentKeysForGroup,
  isDescendantGroup,
  type AudienceCount,
} from "@/lib/segments/hierarchy";
import {
  createSegmentGroup,
  deleteSegmentGroup,
  updateSegmentGroup,
} from "@/app/(admin)/admin/actions";
import { Field, Input, Card, Select } from "@/components/admin/fields";
import { AudienceCountBadge } from "@/components/admin/audience-count-badge";

function validParentOptions(groupId: string | null, groups: SegmentGroup[]): SegmentGroup[] {
  return groups.filter(
    (group) =>
      group.id !== groupId &&
      (groupId ? !isDescendantGroup(group.id, groupId, groups) : true),
  );
}

export function GroupsManager({
  groups,
  countByGroupId,
}: {
  groups: SegmentGroup[];
  countByGroupId: Record<string, AudienceCount>;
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
    name: "",
    description: "",
    parent_id: "",
  });

  const tree = useMemo(() => flattenGroupTreeWithDepth(groups), [groups]);
  const parentOptions = useMemo(() => validParentOptions(null, groups), [groups]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createSegmentGroup({
        name: form.name,
        description: form.description || undefined,
        parent_id: form.parent_id || null,
      });
      if (!res.ok) {
        setError(res.message || "Грешка");
        return;
      }
      setForm({ name: "", description: "", parent_id: "" });
      router.refresh();
    });
  }

  function remove(id: string, name: string) {
    if (
      !confirm(
        `Изтриване на сегмент „${name}"? Групите остават, но се откачат от сегмента.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      await deleteSegmentGroup(id);
      router.refresh();
    });
  }

  function saveEdit() {
    if (!editing) return;
    const target = editing;
    if (!target.name.trim()) {
      setError("Името на сегмента не може да е празно.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await updateSegmentGroup({
        id: target.id,
        name: target.name,
        description: target.description,
      });
      if (!res.ok) {
        setError(res.message || "Грешка при запис на сегмента");
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  function changeParent(id: string, parentId: string | null) {
    startTransition(async () => {
      const res = await updateSegmentGroup({ id, parent_id: parentId });
      if (!res.ok) setError(res.message || "Грешка при промяна на родител");
      else router.refresh();
    });
  }

  return (
    <Card title="Сегменти">
      <p className="mb-4 text-sm text-ink-soft">
        Сегментът обединява групи - не се присвоява директно на абонати.
        При кампания или автоматизация избор на сегмент включва всички групи в
        него (и вложените подсегменти).
      </p>

      <form onSubmit={submit} className="mb-6 grid gap-4 md:grid-cols-4">
        <Field label="Име на сегмент">
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Клиенти"
            required
          />
        </Field>
        <Field label="Родителски сегмент">
          <Select
            value={form.parent_id}
            onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
          >
            <option value="">- Главен сегмент -</option>
            {parentOptions.map((group) => (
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
            Добави сегмент
          </button>
        </div>
      </form>
      {error && <p className="mb-4 text-sm text-coral-600">{error}</p>}

      {tree.length === 0 ? (
        <p className="text-sm text-ink-soft">Няма сегменти - създайте първи по-горе.</p>
      ) : (
        <div className="divide-y divide-ink/5 rounded-xl border border-ink/10">
          {tree.map(({ group, depth }) => {
            const childCount = getDescendantGroupIds(group.id, groups).length;
            const parents = validParentOptions(group.id, groups);
            return (
              <div
                key={group.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
                style={{ paddingLeft: 16 + depth * 20 }}
              >
                {editing?.id === group.id ? (
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-center">
                    <Input
                      value={editing.name}
                      autoFocus
                      disabled={pending}
                      aria-label="Име на сегмента"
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
                      aria-label="Описание на сегмента"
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
                        aria-label="Запази сегмента"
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
                      Групите в сегмента, кампаниите и автоматизациите остават свързани.
                    </p>
                  </div>
                ) : (
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                    <span>
                      {depth > 0 && (
                        <span className="mr-1 text-ink-soft/50">↳</span>
                      )}
                      {group.name}
                    </span>
                    <AudienceCountBadge count={countByGroupId[group.id]} />
                    {childCount > 0 && (
                      <span className="text-xs font-normal text-ink-soft">
                        ({childCount} подсегмент{childCount === 1 ? "" : "а"})
                      </span>
                    )}
                  </p>
                  {group.description && (
                    <p className="text-xs text-ink-soft">{group.description}</p>
                  )}
                </div>
                )}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: group.id,
                        name: group.name,
                        description: group.description ?? "",
                      })
                    }
                    disabled={pending || editing?.id === group.id}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5 hover:text-ink disabled:opacity-40"
                    aria-label={`Преименувай ${group.name}`}
                    title="Преименувай / описание"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <Select
                    value={group.parent_id ?? ""}
                    onChange={(e) => changeParent(group.id, e.target.value || null)}
                    disabled={pending}
                    className="!h-9 !min-h-9 !w-auto !min-w-[9.5rem] !rounded-lg !px-3 !py-0 text-xs leading-none"
                  >
                    <option value="">Главен сегмент</option>
                    {parents.map((parent) => (
                      <option key={parent.id} value={parent.id}>
                        {parent.name}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    onClick={() => remove(group.id, group.name)}
                    disabled={pending}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-coral-500/10 hover:text-coral-600 disabled:opacity-40"
                    aria-label={`Изтрий ${group.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function groupSegmentCount(
  groupId: string,
  groups: SegmentGroup[],
  segmentCountByGroup: Map<string | null, number>,
): number {
  const ids = [groupId, ...getDescendantGroupIds(groupId, groups)];
  return ids.reduce((sum, id) => sum + (segmentCountByGroup.get(id) ?? 0), 0);
}

export { getSegmentKeysForGroup };
