import Link from 'next/link';

// UI-10 — rounded-md already resolves to the approved 12px radius (see
// globals.css's @theme: --radius-md: 12px), so no radius change was needed
// here; this only adds the approved hover lift/shadow and a consistent
// keyboard focus ring. The lift is a real, max-2px translateY (never a
// scale transform, which the design spec explicitly asked to avoid), and
// motion-reduce: disables both the lift and the shadow/colour transition
// for prefers-reduced-motion, matching this project's own established
// pattern (see PageLoadingSkeleton.jsx) rather than inventing a new one.
// focus-visible (not focus) so the ring only appears for keyboard/
// assistive-tech focus, never an incidental mouse click -- the same
// distinction PasswordInput.jsx's own icon button already uses.
const BASE =
  'inline-flex items-center justify-center gap-2 font-sans font-semibold rounded-md cursor-pointer border border-transparent transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue active:translate-y-0';

const SIZES = {
  md: 'px-[18px] py-2 text-sm',
  lg: 'px-[22px] py-[11px] text-base',
  sm: 'px-4 py-1.5 text-xs',
};

// disabled:translate-y-0 / disabled:shadow-none on every variant: a
// disabled button must never look interactive, including the lift/shadow
// this round added -- it still shows the disabled: opacity/cursor styling
// applied once below, on top of whichever variant background is active.
const VARIANTS = {
  'outline-inverse':
    'bg-transparent border-white text-white hover:bg-white hover:text-vyoma-blue disabled:hover:bg-transparent disabled:hover:text-white',
  // Primary — Style B. bg/hover exactly match the approved spec; the
  // existing --color-vyoma-blue-deep token is deliberately left untouched
  // (other components already use it) -- --color-vyoma-blue-darker is a
  // new, separate token for this exact approved hover shade.
  solid:
    'bg-vyoma-blue border-vyoma-blue text-white hover:bg-vyoma-blue-darker hover:shadow-hover disabled:hover:bg-vyoma-blue disabled:hover:shadow-none',
  // Secondary Outline — Style B.
  outline:
    'bg-transparent border-vyoma-blue text-vyoma-blue hover:bg-vyoma-blue hover:text-white disabled:hover:bg-transparent disabled:hover:text-vyoma-blue',
  // Soft Secondary — new.
  // Audit finding: bg-soft-blue-hover (#C6DEF5) with the default
  // text-vyoma-blue measured 4.44:1 -- just under WCAG AA's 4.5:1 for
  // normal text. hover:text-vyoma-blue-darker (the same token Primary's
  // hover already uses) restores 6.77:1 while staying the same colour
  // family, not introducing a new hue just for this one state.
  soft: 'bg-soft-blue border-soft-blue text-vyoma-blue hover:bg-soft-blue-hover hover:border-soft-blue-hover hover:text-vyoma-blue-darker disabled:hover:bg-soft-blue disabled:hover:border-soft-blue disabled:hover:text-vyoma-blue',
  // Donation — new. Preserves every existing donation behaviour/validation/
  // currency-safeguard call site unchanged; this only changes the visual
  // variant a caller may opt into.
  donation:
    'bg-donation-gold border-donation-gold text-donation-ink hover:bg-donation-gold-hover hover:border-donation-gold-hover hover:shadow-hover disabled:hover:bg-donation-gold disabled:hover:shadow-none',
  // Admin semantic variants — new. Colour is the only thing these change;
  // they never alter which action a button performs.
  'admin-success':
    'bg-admin-success border-admin-success text-white hover:bg-admin-success-hover hover:border-admin-success-hover disabled:hover:bg-admin-success',
  'admin-destructive':
    'bg-admin-destructive border-admin-destructive text-white hover:bg-admin-destructive-hover hover:border-admin-destructive-hover disabled:hover:bg-admin-destructive',
};

export function Button({
  variant = 'outline-inverse',
  size = 'md',
  children,
  onClick,
  href,
  target,
  rel,
  type = 'button',
  disabled = false,
  loading = false,
  className = '',
}) {
  // A loading button is disabled (never clickable, never a duplicate
  // submission) and exposes aria-busy so assistive tech announces it --
  // purely additive capability; no existing call site is changed to use
  // it, so no existing submit flow's behaviour changes by this commit.
  const isDisabled = disabled || loading;
  const classes = `${BASE} ${SIZES[size]} ${VARIANTS[variant]} disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-y-0 disabled:shadow-none ${className}`;

  const content = loading ? (
    <>
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
      />
      {children}
    </>
  ) : (
    children
  );

  // href renders a real <a> (via next/link) styled identically — never nest
  // a Link inside a <button>, which is invalid HTML and silently drops the
  // link's content in some browsers. target/rel (Phase B: CMS-editable
  // internal-vs-external CTAs) pass straight through to the underlying <a>.
  if (href) {
    return (
      <Link href={href} target={target} rel={rel} className={classes} aria-disabled={isDisabled || undefined}>
        {content}
      </Link>
    );
  }

  return (
    <button type={type} onClick={onClick} disabled={isDisabled} aria-busy={loading || undefined} className={classes}>
      {content}
    </button>
  );
}
