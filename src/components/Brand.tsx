export function Logo({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <img src="/logo.svg" width={size} height={size} alt=""
      className={`shrink-0 rounded-[26%] ring-1 ring-black/5 shadow-[0_4px_14px_rgba(90,60,20,0.22)] ${className}`} />
  )
}

/** Refined wordmark: upright high-contrast serif in ink, a single italic ampersand, tracked caps tagline. */
export function Wordmark({ className = '', tagline = true, size = 'md' }: { className?: string; tagline?: boolean; size?: 'md' | 'lg' }) {
  const big = size === 'lg'
  return (
    <span className={`flex flex-col leading-none ${className}`}>
      <span className={`wordmark text-ink ${big ? 'text-5xl' : 'text-[28px]'}`}>
        Lis <span className="wordmark-amp text-rose">&amp;</span> Kie
      </span>
      {tagline && <span className={`mt-1.5 whitespace-nowrap font-sans ${big ? '' : 'hidden sm:block'} font-semibold uppercase text-muted ${big ? 'text-xs tracking-[0.42em]' : 'text-[9.5px] tracking-[0.38em]'}`}>Travel · 2027</span>}
    </span>
  )
}
