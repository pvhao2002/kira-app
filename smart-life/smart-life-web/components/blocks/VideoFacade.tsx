'use client';

import {useState} from 'react';

/**
 * YouTube behind a facade: no player, cookie or third-party script until the reader asks (spec §10.4). Without JS the
 * link still opens the video on YouTube.
 */
export function VideoFacade({videoId, title}: {videoId: string; title: string}) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe className="aspect-video w-full rounded-lg" src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
              title={title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen/>
    );
  }
  return (
    <a href={`https://www.youtube.com/watch?v=${videoId}`} onClick={e => { e.preventDefault(); setPlaying(true); }}
       className="group relative block overflow-hidden rounded-lg bg-ink" aria-label={`Phát video: ${title}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" width={480} height={360} loading="lazy"
           className="aspect-video w-full object-cover opacity-90 group-hover:opacity-100"/>
      <span className="absolute inset-0 grid place-items-center">
        <span className="rounded-full bg-white/95 px-5 py-3 font-sans text-sm font-semibold text-ink shadow">Phát video</span>
      </span>
    </a>
  );
}
