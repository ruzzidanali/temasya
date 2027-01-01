/** Joint angles in radians. Positive swings a limb forward. Knees bend negative. */
export interface Pose {
  /* `out` spreads an arm sideways. For an arm raised overhead, negative values spread it. */
  lean: number; twist: number; head: number; pitch: number; lift: number;
  armR: number; armL: number; outR: number; outL: number; elbowR: number; elbowL: number;
  thighR: number; thighL: number; kneeR: number; kneeL: number;
  /** Turn of the hips, sideways lean, and turn of the head. Positive turns left and leans right. */
  hips: number; side: number; look: number;
  /** Legs apart, and toes pointed down. */
  spreadR: number; spreadL: number; toeR: number; toeL: number;
}
export const STAND: Pose = {
  lean: 0, twist: 0, head: 0, pitch: 0, lift: 0,
  armR: 0.05, armL: 0.05, outR: 0.12, outL: 0.12, elbowR: 0.25, elbowL: 0.25,
  thighR: 0, thighL: 0, kneeR: 0, kneeL: 0,
  hips: 0, side: 0, look: 0, spreadR: 0.03, spreadL: 0.03, toeR: 0, toeL: 0,
};
