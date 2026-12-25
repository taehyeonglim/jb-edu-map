/** A frame that took longer than this is late: well below 60 a second, still above 30. */
const LATE_MS = 26;
/** Frames looked at before deciding. */
const WINDOW = 24;

/**
 * Picks how many pixels to draw. Every light stays one person, so on a slow
 * device only the resolution can give way. It never comes back up: a picture
 * that switches to and fro is worse than a soft one.
 */
export class Pace {
  ratio: number;
  private last: number | null = null;
  private seen = 0;
  private late = 0;

  constructor(screen: number, limit: number) {
    this.ratio = Math.min(screen || 1, limit);
  }

  /** Notes a frame of a running animation. */
  frame(now: number) {
    if (this.last !== null) {
      this.seen++;
      if (now - this.last > LATE_MS) this.late++;
      if (this.seen === WINDOW) {
        // Most of them, not the average: loading may hold up a few frames on any device.
        if (this.late > WINDOW * 0.6) this.ratio = [1.5, 1, 0.75].find((step) => step < this.ratio) ?? this.ratio;
        this.seen = this.late = 0;
      }
    }
    this.last = now;
  }

  /** The animation is over; the time until the next one says nothing. */
  pause() {
    this.last = null;
  }
}
