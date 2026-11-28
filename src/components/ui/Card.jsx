export function Card({ children, className = "", ...props }) {
  return (
    <div className={`card-surface p-6 ${className}`} {...props}>
      {children}
    </div>
  );
}
