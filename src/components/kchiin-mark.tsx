export function KchiinMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M9.2 6.5v19"
        stroke="currentColor"
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <path
        d="M22.2 6.8 11.4 16l10.8 9.2"
        stroke="currentColor"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24.4" cy="9.6" r="2.4" fill="currentColor" opacity="0.72" />
    </svg>
  );
}
