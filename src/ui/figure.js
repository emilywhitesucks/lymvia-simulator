/** Body outline showing the vessel's height below the heart. */
import { clamp } from "../engine/math.js";

/** Joints: head, neck, hip, knee, foot, elbow, hand. */
const POSES = {
  Lying: [[30, 87], [56, 88], [100, 88], [145, 88], [187, 88], [85, 105], [120, 107]],
  Sitting: [[65, 18], [65, 39], [65, 85], [113, 85], [113, 136], [78, 66], [107, 65]],
  Standing: [[84, 14], [84, 34], [84, 81], [87, 110], [86, 140], [92, 55], [94, 74]],
  Walking: [[84, 14], [84, 34], [83, 81], [101, 107], [108, 139], [98, 53], [108, 68]],
};

export function bodyFigure(p) {
  const pose = structuredClone(POSES[p.posture] ?? POSES.Standing);
  const [head, neck, hip, knee, foot, elbow, hand] = pose;
  const lying = p.posture === "Lying", sitting = p.posture === "Sitting", walking = p.posture === "Walking";
  const heart = lying ? [69, 84] : [neck[0], neck[1] + 9];
  if (p.site === "Arm" && !lying) {
    hand[1] = clamp(heart[1] + p.height, 9, 86);
    hand[0] = neck[0] + Math.sqrt(Math.max(80, 1849 - (hand[1] - neck[1]) ** 2));
    elbow[0] = neck[0] + 9;
    elbow[1] = Math.min(neck[1] + 22, hand[1] + 14);
  }
  const spot = p.site === "Arm" ? hand : p.site === "Groin" ? hip : foot;
  const limb = (points, width, color) =>
    `<polyline fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" points="${points.map((q) => q.join(",")).join(" ")}"/>`;
  const shift = (q, dx, dy) => [q[0] + dx, q[1] + dy];
  const body = "#2f6266", far = "#8fb3b2", floor = "#b9cdc9";
  const gaugeX = lying ? 241 : 164, gaugeY = clamp(heart[1] + 0.97 * p.height, 7, 150);
  const support = sitting
    ? limb([[53, 140], [53, 94], [102, 94], [102, 140]], 5, floor)
    : lying ? limb([[14, 117], [206, 117]], 6, floor) : limb([[50, 149], [125, 149]], 3, floor);
  const farLeg = walking ? [shift(hip, -2, 0), [76, 110], [60, 136]] : [shift(hip, -4, 0), shift(knee, -8, 2), shift(foot, -9, 0)];
  const farArm = walking ? limb([shift(neck, 0, 0), [72, 55], [62, 70]], 7, far) : "";
  const below = p.height === 0 ? "Level with the heart" : `${Math.abs(p.height)} cm ${p.height > 0 ? "below" : "above"} the heart`;
  return `<div class="postureFigure"><svg viewBox="0 0 277 163" role="img" aria-label="${p.posture}. ${p.site} vessel, ${below.toLowerCase()}.">
${support}${farArm}${limb(farLeg, 10, far)}${limb([hip, knee, foot, shift(foot, lying ? 1 : 11, lying ? -10 : 1)], 11, body)}
${limb([head, neck], 9, body)}${limb([neck, hip], 24, body)}<circle cx="${head[0]}" cy="${head[1]}" r="11" fill="${body}"/>
${limb([shift(neck, lying ? 0 : 6, lying ? 9 : -2), elbow, hand], 8, "#79a5a5")}
<path d="M${heart[0]} ${heart[1]} H${gaugeX}" stroke="#b3132f" stroke-dasharray="4 4"/>
<circle cx="${heart[0]}" cy="${heart[1]}" r="5" fill="#c32d47" stroke="white"/>
<circle cx="${spot[0]}" cy="${spot[1]}" r="6" fill="#007e61" stroke="white" stroke-width="2"/>
<path d="M${gaugeX} ${heart[1]} V${gaugeY}" stroke="#007e61" stroke-width="2"/>
<path d="M${spot[0]} ${spot[1]} L${gaugeX} ${gaugeY}" stroke="#007e61" stroke-dasharray="3 4" fill="none"/>
<circle cx="${gaugeX}" cy="${gaugeY}" r="4" fill="#007e61"/>
<text x="${lying ? 154 : 173}" y="${lying ? 34 : 25}" fill="#96122a" font-size="13">Heart level</text>
<text x="${lying ? 154 : 173}" y="${lying ? 55 : 84}" fill="#0a5f4d" font-size="16" font-weight="bold">${Math.abs(p.height)} cm</text></svg>
<p><b>${p.site} vessel.</b> ${below}.</p></div>`;
}
