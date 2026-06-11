/**
 * Input — keyboard + mouse with edge detection.
 *
 * Actions:
 *   move: WASD / arrows
 *   jump: Space          (light ninja: press again mid-air = double jump;
 *                         dark ninja: press again mid-air = air dash)
 *   light attack: J or Left Mouse
 *   heavy attack: K or Right Mouse
 *   special: L or E
 */

export type Action = 'jump' | 'light' | 'heavy' | 'special';

export class Input {
  private keys = new Set<string>();
  private pressedActions = new Set<Action>();
  enabled = true;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      const a = this.actionForKey(e.code);
      if (a && this.enabled) this.pressedActions.add(a);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) this.pressedActions.add('light');
      if (e.button === 2) this.pressedActions.add('heavy');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private actionForKey(code: string): Action | null {
    switch (code) {
      case 'Space':
        return 'jump';
      case 'KeyJ':
        return 'light';
      case 'KeyK':
        return 'heavy';
      case 'KeyL':
      case 'KeyE':
        return 'special';
      default:
        return null;
    }
  }

  /** movement vector in input space: x = right, y = forward; normalized */
  moveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  /** true exactly once per press */
  consumePressed(a: Action): boolean {
    if (this.pressedActions.has(a)) {
      this.pressedActions.delete(a);
      return true;
    }
    return false;
  }

  /** call at end of each frame */
  endFrame() {
    this.pressedActions.clear();
  }
}
