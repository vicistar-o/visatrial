interface VisaTrialLogoProps {
  size?: number;
  className?: string;
}

export function VisaTrialLogo({ size = 22, className = '' }: VisaTrialLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="512" height="512" rx="116" fill="#0C0C0F" />
      <rect
        x="2"
        y="2"
        width="508"
        height="508"
        rx="114"
        stroke="#FFFFFF"
        strokeOpacity="0.1"
        strokeWidth="6"
      />
      <path d="M324 162V358" stroke="#52525B" strokeWidth="44" strokeLinecap="round" />
      <path
        d="M124 162L206 358L292 162H388"
        stroke="#F5F5F7"
        strokeWidth="44"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="388" cy="342" r="22" fill="#EF4444" />
    </svg>
  );
}
