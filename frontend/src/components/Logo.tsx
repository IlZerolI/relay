export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" stroke="#3a4148" />
      <path d="M7 17V7h5.2a3.3 3.3 0 0 1 .6 6.55L17 17h-3.1l-3.7-3.3H9.4V17H7Z" fill="#d3f36b" />
      <path d="M9.4 9.2h2.7a1.3 1.3 0 0 1 0 2.6H9.4V9.2Z" fill="#0b0d10" />
    </svg>
  );
}
