export function Logo({ size = 36, className = '' }: { size?: number; className?: string }) {
  return <img src="/logo.svg" width={size} height={size} alt="" className={`shrink-0 rounded-[28%] shadow-[0_2px_8px_rgba(90,60,20,0.25)] ${className}`} />
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand font-semibold text-rose ${className}`}>
      Lis <span className="text-straw">&amp;</span> Kie
    </span>
  )
}
