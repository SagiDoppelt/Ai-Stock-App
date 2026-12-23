import { inputClass, buttonClass } from "@/components/ui/primitives";

/** Plain GET form so it works without client JS; suggestions come from the tracked universe. */
export function SymbolPicker({ action, current, suggestions }: { action: string; current: string | null; suggestions: string[] }) {
  return (
    <form action={action} method="get" className="flex flex-wrap items-center gap-2">
      <label htmlFor="symbol-input" className="text-xs text-muted">
        סימול
      </label>
      <input id="symbol-input" name="symbol" list="symbol-suggestions" defaultValue={current ?? ""} placeholder="למשל X-CHIP" className={`${inputClass} w-40 uppercase`} required maxLength={10} />
      <datalist id="symbol-suggestions">
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <button type="submit" className={buttonClass}>
        ניתוח
      </button>
    </form>
  );
}
