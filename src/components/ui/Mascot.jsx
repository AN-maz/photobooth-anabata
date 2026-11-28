const MASCOTS = {
  1: "/mascot/mascot-1.png",
  2: "/mascot/mascot-2.png",
};

export function Mascot({ pose = 1, size = 96, className = "" }) {
  return (
    <img
      src={MASCOTS[pose] ?? MASCOTS[1]}
      alt="Maskot Anabata"
      width={size}
      height={size}
      className={`select-none ${className}`}
    />
  );
}
