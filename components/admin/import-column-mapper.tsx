"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Input, Select } from "@/components/admin/fields";
import {
  IMPORT_FIELDS,
  importHeaderKey,
  type ColumnChoice,
  type ColumnTarget,
  type ImportColumn,
  type ImportFieldKey,
  type ImportSheet,
} from "@/lib/admin/import-subscribers";
import { cn } from "@/lib/utils";

export type ImportFactLabelOption = { label: string; count: number };

const NEW_VALUE = "new";
const IGNORE_VALUE = "ignore";

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function sameTarget(a: ColumnTarget, b: ColumnTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "field" && b.kind === "field") return a.field === b.field;
  if (a.kind === "fact" && b.kind === "fact") {
    return importHeaderKey(a.label) === importHeaderKey(b.label);
  }
  return true;
}

function badge(choice: ColumnChoice): { text: string; className: string } {
  const quiet = "border-ink/10 bg-ink/5 text-ink-soft";
  const good = "border-forest-100 bg-forest-50 text-forest-700";
  const look = "border-amber-200 bg-amber-50 text-amber-800";
  if (choice.target.kind === "ignore") {
    return {
      text: choice.reason === "system" ? "служебна, не се внася" : "не се внася",
      className: quiet,
    };
  }
  switch (choice.reason) {
    case "known":
      return { text: "разпозната", className: good };
    case "existing":
      return { text: "съществуващо поле", className: good };
    case "remembered":
      return { text: "както миналия път", className: good };
    case "content":
      return { text: "по съдържанието, провери", className: look };
    case "new":
      return { text: "нова колона", className: look };
    default:
      return { text: "избрано от теб", className: quiet };
  }
}

/**
 * Every column of the file and where it goes: a field of the subscriber, a
 * line under „Информация за човека“ (existing or new), or nowhere. Unknown
 * columns start as new lines named after the column.
 */
export function ImportColumnMapper({
  sheet,
  choices,
  suggested,
  factLabels,
  disabled,
  onChange,
}: {
  sheet: ImportSheet;
  choices: ColumnChoice[];
  /** The starting choices — „Върни предложеното“ goes back to them. */
  suggested: ColumnChoice[];
  factLabels: ImportFactLabelOption[];
  disabled?: boolean;
  onChange: (choices: ColumnChoice[]) => void;
}) {
  const existingByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const fact of factLabels) {
      const key = importHeaderKey(fact.label);
      if (key && !map.has(key)) map.set(key, fact.label);
    }
    return map;
  }, [factLabels]);

  // Columns being named as a new field: they stay „new“ while the name is
  // typed, even when it happens to match a field that already exists.
  const [naming, setNaming] = useState<Set<number>>(() => new Set());
  const setNamingFor = (index: number, on: boolean) =>
    setNaming((prev) => {
      if (prev.has(index) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });

  const valueOf = (target: ColumnTarget): string => {
    if (target.kind === "ignore") return IGNORE_VALUE;
    if (target.kind === "field") return `field:${target.field}`;
    const same = existingByKey.get(importHeaderKey(target.label));
    return same ? `fact:${same}` : NEW_VALUE;
  };

  const newLabelFor = (column: ImportColumn, index: number): string => {
    const start = suggested[index]?.target;
    if (start?.kind === "fact" && !existingByKey.has(importHeaderKey(start.label))) {
      return start.label;
    }
    return column.header;
  };

  const setTarget = (index: number, target: ColumnTarget) => {
    onChange(
      choices.map((choice, i) => (i === index ? { target, reason: "user" } : choice)),
    );
  };

  const pick = (column: ImportColumn, index: number, value: string) => {
    setNamingFor(index, value === NEW_VALUE);
    if (value === IGNORE_VALUE) return setTarget(index, { kind: "ignore" });
    if (value === NEW_VALUE) {
      return setTarget(index, { kind: "fact", label: newLabelFor(column, index) });
    }
    if (value.startsWith("field:")) {
      return setTarget(index, { kind: "field", field: value.slice(6) as ImportFieldKey });
    }
    if (value.startsWith("fact:")) {
      return setTarget(index, { kind: "fact", label: value.slice(5) });
    }
  };

  const toFields = choices.filter((c) => c.target.kind === "field").length;
  const toFacts = choices.filter((c) => c.target.kind === "fact");
  const newFacts = toFacts.filter(
    (c) => c.target.kind === "fact" && !existingByKey.has(importHeaderKey(c.target.label)),
  ).length;
  const ignored = choices.filter((c) => c.target.kind === "ignore").length;
  const hasEmail = choices.some(
    (c) => c.target.kind === "field" && c.target.field === "email",
  );
  const toCheck = sheet.columns.filter(
    (_, i) => choices[i]?.reason === "new" || choices[i]?.reason === "content",
  );
  const changed = choices.some(
    (choice, i) => suggested[i] && !sameTarget(choice.target, suggested[i].target),
  );

  /** Two columns on one field: only the first filled one is used. */
  const sharedField = (index: number): string | null => {
    const target = choices[index]?.target;
    if (target?.kind !== "field") return null;
    const first = choices.findIndex(
      (c) => c.target.kind === "field" && c.target.field === target.field,
    );
    return first !== index ? sheet.columns[first]?.header ?? null : null;
  };

  return (
    <div className="mt-5 rounded-2xl border border-ink/10 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-semibold">Колони във файла</p>
        <p className="text-xs text-ink-soft [font-variant-numeric:tabular-nums]">
          {toFields} към профила · {toFacts.length} в „Информация за човека“
          {newFacts > 0 && ` (${newFacts} нови)`}
          {ignored > 0 && ` · ${ignored} не се внасят`}
        </p>
      </div>

      {sheet.headerLine > 1 && (
        <p className="mt-1 text-xs text-ink-soft">
          Заглавията са на ред {sheet.headerLine}
          {sheet.title ? `. Над тях пише „${clip(sheet.title, 80)}“ и това не се внася.` : "."}
        </p>
      )}
      {sheet.headerLine === 0 && sheet.columns.length > 0 && (
        <p className="mt-1 text-xs text-ink-soft">
          Файлът няма ред със заглавия. Колоните са разпознати по съдържанието.
        </p>
      )}

      {!hasEmail && (
        <div className="mt-3 rounded-xl border border-coral-300 bg-coral-300/10 p-3 text-sm text-coral-700">
          Няма колона за имейл. Избери в коя колона са имейлите, без тях никой не се внася.
        </div>
      )}

      {toCheck.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">
            {toCheck.length === 1
              ? "1 колона е нова или разпозната по съдържанието"
              : `${toCheck.length} колони са нови или разпознати по съдържанието`}
            : {toCheck.map((c) => `„${clip(c.header, 40)}“`).join(", ")}
          </p>
          <p className="mt-0.5 text-xs">
            Новата колона става ново поле в „Информация за човека“. Ако е същото като
            поле, което вече имаш, избери го от списъка. Ако не ти трябва, избери „Не
            внасяй“.
          </p>
        </div>
      )}

      <ul className="mt-3 divide-y divide-ink/5">
        {sheet.columns.map((column, index) => {
          const choice = choices[index];
          if (!choice) return null;
          const value =
            naming.has(index) && choice.target.kind === "fact"
              ? NEW_VALUE
              : valueOf(choice.target);
          const tag = badge(choice);
          const shared = sharedField(index);
          return (
            <li
              key={column.index}
              className="grid gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start md:gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-words font-medium" title={column.header}>
                    {clip(column.header, 90)}
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] leading-none",
                      tag.className,
                    )}
                  >
                    {tag.text}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-ink-soft" title={column.samples.join(" · ")}>
                  <span className="[font-variant-numeric:tabular-nums]">
                    {column.filled} попълнени
                  </span>
                  {column.samples.length > 0 && ` · ${column.samples.join(" · ")}`}
                </p>
                {shared && (
                  <p className="mt-0.5 text-xs text-amber-700">
                    Същото поле като „{clip(shared, 40)}“: взима се първата попълнена клетка.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Select
                  value={value}
                  disabled={disabled}
                  aria-label={`Къде отива колона „${column.header}“`}
                  onChange={(e) => pick(column, index, e.target.value)}
                >
                  <option value={NEW_VALUE}>Ново поле в „Информация за човека“</option>
                  <optgroup label="Профил на човека">
                    {IMPORT_FIELDS.map((field) => (
                      <option key={field.key} value={`field:${field.key}`}>
                        {field.label}
                      </option>
                    ))}
                  </optgroup>
                  {factLabels.length > 0 && (
                    <optgroup label="Съществуващо поле в „Информация за човека“">
                      {factLabels.map((fact) => (
                        <option key={fact.label} value={`fact:${fact.label}`}>
                          {clip(fact.label, 60)} ({fact.count})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value={IGNORE_VALUE}>Не внасяй тази колона</option>
                </Select>
                {value === NEW_VALUE && choice.target.kind === "fact" && (
                  <Input
                    value={choice.target.label}
                    disabled={disabled}
                    maxLength={300}
                    aria-label={`Име на новото поле за „${column.header}“`}
                    placeholder={column.header}
                    onChange={(e) => {
                      setNamingFor(index, true);
                      setTarget(index, { kind: "fact", label: e.target.value });
                    }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {changed && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setNaming(new Set());
            onChange(suggested);
          }}
          className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Върни предложеното
        </button>
      )}
    </div>
  );
}
