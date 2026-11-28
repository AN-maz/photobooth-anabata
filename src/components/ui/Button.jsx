import { Link } from "react-router-dom";

const VARIANTS = {
  primary:
    "bg-gradient-to-r from-gold-400 to-gold-500 text-night-900 font-bold hover:brightness-110 glow-gold",
  secondary:
    "bg-transparent border border-gold-300/60 text-gold-300 hover:bg-gold-300/10",
  ghost: "bg-white/10 text-paper hover:bg-white/20",
  ember: "bg-ember-500 text-paper hover:bg-ember-600",
};

const SIZES = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-5 py-2.5 text-base",
  lg: "px-7 py-3.5 text-lg",
};

export function Button({
  children,
  variant = "primary",
  size = "md",
  to,
  className = "",
  ...props
}) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-full font-display transition
    disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
  if (to) {
    return (
      <Link to={to} className={cls} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <button className={cls} {...props}>
      {children}
    </button>
  );
}
