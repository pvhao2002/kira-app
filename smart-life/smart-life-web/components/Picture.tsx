import type {Image} from '@/lib/api';

/**
 * A responsive image from the media host. Width/height reserve space (CLS); below-the-fold images are lazy, the
 * LCP one passes `priority` (spec §10.4). A missing image shows a sized placeholder (spec §3.2).
 */
export function Picture({image, sizes, priority = false, className = '', ratio = '4 / 3'}: {
  image: Image | null; sizes: string; priority?: boolean; className?: string; ratio?: string;
}) {
  if (!image || image.sources.length === 0) {
    return <div className={`bg-canvas ${className}`} style={{aspectRatio: ratio}} aria-hidden="true"/>;
  }
  const sorted = [...image.sources].sort((a, b) => a.width - b.width);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; the media host serves the widths
    <img src={sorted.at(-1)!.url} srcSet={sorted.map(s => `${s.url} ${s.width}w`).join(', ')} sizes={sizes}
         alt={image.alt} width={image.width ?? undefined} height={image.height ?? undefined}
         loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async"
         className={`h-auto w-full bg-canvas object-cover ${className}`}/>
  );
}
