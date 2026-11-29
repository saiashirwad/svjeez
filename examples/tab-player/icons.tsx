import type { ReactNode } from "react";

/** Small line icons on a 16px grid: 1.5px stroke, round caps and joins. */
const Icon = ({ children, fill }: { children: ReactNode; fill?: boolean }) => (
  <svg
    className="icon"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    fill={fill ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const PlayIcon = () => (
  <Icon fill>
    <path d="M5.5 3.5v9l7-4.5z" />
  </Icon>
);
export const PauseIcon = () => (
  <Icon fill>
    <rect x="4.5" y="3.5" width="2.5" height="9" rx="0.75" />
    <rect x="9" y="3.5" width="2.5" height="9" rx="0.75" />
  </Icon>
);
export const SkipBackIcon = () => (
  <Icon>
    <path d="M4 3.5v9M12 3.5L6.5 8l5.5 4.5z" />
  </Icon>
);
export const PrevIcon = () => (
  <Icon>
    <path d="M9.5 3.5L5 8l4.5 4.5" />
  </Icon>
);
export const NextIcon = () => (
  <Icon>
    <path d="M6.5 3.5L11 8l-4.5 4.5" />
  </Icon>
);
export const RepeatIcon = () => (
  <Icon>
    <path d="M3 7.5v-1a2 2 0 0 1 2-2h8M11 2.5l2 2-2 2M13 8.5v1a2 2 0 0 1-2 2H3M5 9.5l-2 2 2 2" />
  </Icon>
);
export const SlidersIcon = () => (
  <Icon>
    <path d="M2.5 5h5M12 5h1.5M2.5 11H4M8.5 11h5" />
    <circle cx="9.75" cy="5" r="1.75" />
    <circle cx="6.25" cy="11" r="1.75" />
  </Icon>
);
export const DocIcon = () => (
  <Icon>
    <path d="M4.5 2.5h5l3 3v8h-8zM9.5 2.5v3h3M6.5 8.5h3M6.5 11h3" />
  </Icon>
);
export const ChevronDownIcon = () => (
  <Icon>
    <path d="M4 6l4 4 4-4" />
  </Icon>
);
export const XIcon = () => (
  <Icon>
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </Icon>
);
export const CopyIcon = () => (
  <Icon>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
  </Icon>
);
export const CheckIcon = () => (
  <Icon>
    <path d="M3.5 8.5l3 3 6-7" />
  </Icon>
);
