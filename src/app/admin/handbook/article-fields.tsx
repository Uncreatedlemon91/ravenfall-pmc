import { inputClass } from "@/components/action-form";

type Values = {
  title?: string;
  slug?: string;
  category?: string;
  body?: string;
  required?: boolean;
  qualification_id?: number | null;
  sort_order?: number;
};

export function ArticleFields({ a = {}, quals }: { a?: Values; quals: { id: number; code: string; name: string }[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block space-y-1 text-sm sm:col-span-2">
        <span className="font-medium">Title</span>
        <input name="title" required maxLength={120} defaultValue={a.title} className={inputClass} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">URL slug</span>
        <input name="slug" maxLength={80} defaultValue={a.slug} placeholder="From the title" className={inputClass} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Category</span>
        <input name="category" maxLength={40} defaultValue={a.category ?? "General"} className={inputClass} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Passing the quiz proposes</span>
        <select name="qualification_id" defaultValue={a.qualification_id ?? ""} className={inputClass}>
          <option value="">Nothing</option>
          {quals.map((q) => (
            <option key={q.id} value={q.id}>{q.code} · {q.name}</option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Order in category</span>
        <input name="sort_order" type="number" min={-999} max={999} defaultValue={a.sort_order ?? 0} className={inputClass} />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="required" defaultChecked={a.required} className="accent-[var(--color-accent)]" />
        Required reading for recruits (shows on their checklist)
      </label>
      <label className="block space-y-1 text-sm sm:col-span-2">
        <span className="font-medium">Body</span>
        <textarea name="body" rows={18} maxLength={20000} defaultValue={a.body} className={`${inputClass} font-mono`} />
        <span className="block text-xs text-muted">
          Markdown: # Heading, ## Subheading, - lists, 1. numbered, &gt; quote, **bold**, *italic*, `code`, [link](https://…). Blank line between paragraphs.
        </span>
      </label>
    </div>
  );
}
