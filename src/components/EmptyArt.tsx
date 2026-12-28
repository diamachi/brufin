export function EmptyArt({ kind }: { kind: 'income' | 'expense' | 'card' | 'loan' }) {
  return (
    <svg
      aria-hidden="true"
      className="mx-auto h-20 w-32 text-[var(--brufin-accent-ink)]"
      viewBox="0 0 128 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g opacity=".45">
        <path d="M12 67h104M6 71h18m81 0h17M23 14v8m-4-4h8M101 39v8m-4-4h8" />
        <circle cx="110" cy="23" r="2" />
        <circle cx="16" cy="53" r="2" />
      </g>
      {kind === 'card' ? (
        <g transform="rotate(-9 63 39)">
          <rect x="32" y="18" width="64" height="42" rx="7" />
          <rect x="41" y="28" width="12" height="9" rx="2" />
          <path d="M41 48h8m5 0h8m5 0h8m5 0h8m-7-20q4 4 0 8m4-11q7 7 0 14" />
        </g>
      ) : kind === 'expense' ? (
        <path d="M41 66V11l6 4 6-4 6 4 6-4 6 4 6-4 6 4v51l-7-4-7 4-7-4-7 4-7-4zM50 26h24M50 34h14m5 0h5M50 42h9m10 0h5M50 54h24" />
      ) : (
        <>
          <path d="M32 66V35h62v31M28 35l35-19 35 19zM42 40v20m13-20v20m13-20v20m13-20v20M28 66h70" />
          <circle cx="63" cy="27" r="3" />
          <path transform={kind === 'loan' ? 'rotate(180 93 16)' : undefined} d="M93 7v17m-6-11 6-6 6 6" />
        </>
      )}
    </svg>
  );
}
