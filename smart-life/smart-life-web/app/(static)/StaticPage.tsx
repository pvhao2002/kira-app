import {canonical} from '@/lib/seo';

/** Policy pages: one reading column. Their wording needs the owner's legal check before go-live (spec §13.9). */
export function StaticPage({title, children}: {title: string; children: React.ReactNode}) {
  return (
    <div className="wrap py-8 sm:py-12">
      <div className="measure mx-auto">
        <h1 className="font-sans text-[1.875rem] font-bold leading-tight tracking-tight sm:text-4xl">{title}</h1>
        <div className="prose-read mt-6">{children}</div>
      </div>
    </div>
  );
}

export const staticMeta = (title: string, path: string, description: string) =>
  ({title, description, alternates: {canonical: canonical(path)}});
