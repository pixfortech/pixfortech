import { authCells, type AuthCell, type AuthEmotion } from "@/pixel/auth/emotions";
import { MASCOT_GRID } from "@/pixel/mascot/sprites";

const FILL: Record<AuthCell["k"], string> = {
  body: "#5a5a68", foot: "#3a3a46", arm: "#6b6b7a", hand: "#8a8a9a", eye: "#f4f1ea", pupil: "#101013", lid: "#5a5a68", mouth: "#16161a", brow: "#26262e", ember: "#ff5a2c", fx: "#ff5a2c",
};

/** PiP drawn once on the server from the same cells as the live mascot: no script, no motion. */
export function StaticPip({ emotion = "idle", className }: { emotion?: AuthEmotion; className?: string }) {
  return (
    <svg viewBox={`0 0 ${MASCOT_GRID} ${MASCOT_GRID}`} className={className} aria-hidden="true" focusable="false">
      {authCells(emotion).map((c) => (
        <rect key={c.id} x={c.x + 0.06} y={c.y + 0.06} width={0.88} height={0.88} rx={0.12} fill={FILL[c.k]} />
      ))}
    </svg>
  );
}
