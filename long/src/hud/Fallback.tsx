import { BRAND, DISCLAIMER, KEEPERS } from '../content'
import { Mark } from './Logo'

const WHY = {
  webgl: 'The 3D walk needs WebGL, and this browser could not start it. Turning on hardware acceleration usually fixes that.',
  load: 'Part of the 3D walk did not load. Reloading the page usually fixes that.',
}

/** Shown when the scene cannot start. Same story, no canvas. */
export function Fallback({ why }: { why: keyof typeof WHY }) {
  return (
    <main data-scrollable className="h-full overflow-y-auto bg-[linear-gradient(#0a1118,#1f2d37_60%,#46545e)] text-snow">
      <div className="mx-auto grid min-h-full max-w-5xl content-between gap-14 px-6 py-8 md:px-10">
        <div className="flex items-center gap-3"><Mark /><span className="text-[17px] font-semibold">{BRAND.name}</span></div>
        <div>
          <svg viewBox="0 0 600 220" className="mb-8 w-full max-w-xl" aria-hidden>
            <circle cx="430" cy="92" r="74" fill="#e9dfca" />
            <g fill="#0a1118">
              <path d="M40 120c70-8 118-34 160-78 42 44 90 70 160 78l-14 10H54z" />
              <path d="M92 130h216v26H92zM14 170c60-4 90-14 112-30h148c22 16 52 26 112 30l-12 10H26zM70 180h260v34H70z" />
            </g>
            <g fill="#ffc27a"><path d="M112 134h30v18h-30zM150 134h30v18h-30zM220 134h30v18h-30zM258 134h30v18h-30zM92 184h34v26H92zM134 184h34v26h-34zM232 184h34v26h-34zM274 184h34v26h-34z" /></g>
            <path d="M0 214h600v6H0z" fill="#eef1f7" />
          </svg>
          <h1 className="max-w-[16ch] text-[40px] leading-[1.02] font-medium tracking-[-0.03em] md:text-[56px]">{BRAND.mission}</h1>
          <p className="mt-5 max-w-[48ch] text-[16px] leading-[1.6]">{WHY[why]} Here is the short version.</p>
        </div>
        <div className="grid gap-10 md:grid-cols-2">
          {KEEPERS.map((k) => (
            <section key={k.no}>
              <h2 className="text-[28px] font-medium tracking-[-0.02em]">{k.name} <span className="font-brush text-lamp">{k.kanji}</span></h2>
              <p className="mt-3 text-[16px] leading-[1.6]">{k.summary}</p>
            </section>
          ))}
        </div>
        <p className="text-[13px]">{DISCLAIMER}</p>
      </div>
    </main>
  )
}
