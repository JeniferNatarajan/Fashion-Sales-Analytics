export function LogoMark({ size = 40 }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size * 0.66} height={size * 0.66} fill="none">
        <path
          d="M8 39h10l6.5-16 9 22 7-14 4.5 8H56"
          stroke="#ffffff"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default function Logo({ size = 40, subtitle = 'Sales Analytics' }) {
  return (
    <span className="brand">
      <LogoMark size={size} />
      <span className="brand-text">
        <strong>FashionPulse</strong>
        <small>{subtitle}</small>
      </span>
    </span>
  );
}
