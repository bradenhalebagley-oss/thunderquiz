export function Bolt({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M18.2 1.5 4.8 18.2h8.1L12.4 30.5l14.8-17.4h-8.4L18.2 1.5Z"
      />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-black tracking-tight ${className}`}>
      <Bolt className="size-7 text-[#c41230]" />
      ThunderQuiz
    </span>
  );
}
