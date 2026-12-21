import { setOpCover } from "@/app/ops/actions";
import { ActionForm } from "@/components/action-form";
import { CoverImage } from "@/components/cover-image";
import { coverFor, wallpapers } from "@/lib/wallpapers";

/** Leaders pick an op's cover from the wallpapers, or reshuffle it. */
export function CoverPicker({ op }: { op: { id: number; cover_image: string | null } }) {
  const current = coverFor(op);
  if (!current) return null;
  return (
    <section className="card overflow-hidden" aria-labelledby="cover">
      <div className="relative aspect-[21/6] bg-surface-2">
        <CoverImage wallpaper={current} sizes="(min-width: 1152px) 1100px, 100vw" className="object-[50%_30%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-bg/90 to-transparent" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-5">
          <h2 id="cover" className="display text-xl">Cover image</h2>
          <ActionForm action={setOpCover} submitLabel="Shuffle" className="!space-y-0" toast>
            <input type="hidden" name="op_id" value={op.id} />
            <input type="hidden" name="cover_image" value="random" />
          </ActionForm>
        </div>
      </div>
      <details className="p-5">
        <summary className="cursor-pointer text-sm text-accent hover:text-accent-hover">Choose a different image</summary>
        <ActionForm action={setOpCover} submitLabel="Use this image" buttonClassName="btn-primary px-4 py-2" className="mt-4" toast>
          <input type="hidden" name="op_id" value={op.id} />
          <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            <legend className="sr-only">Cover image</legend>
            {wallpapers.map((w) => (
              <label key={w.file} className="relative block aspect-video cursor-pointer overflow-hidden rounded-sm border-2 border-transparent has-[:checked]:border-accent" title={w.alt}>
                <input type="radio" name="cover_image" value={w.file} defaultChecked={w.file === current.file} className="peer sr-only" />
                <CoverImage wallpaper={w} sizes="200px" />
                <span className="sr-only">{w.alt}</span>
              </label>
            ))}
          </fieldset>
        </ActionForm>
      </details>
    </section>
  );
}
