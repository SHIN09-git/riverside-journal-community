// The world owns all durable state. A frame can only propose a timed input for
// the same map hash and command number as the last redraw.
import type Phaser from 'phaser';
import type { WorldStore } from '../world/store';
import { fieldOpen, fieldWindow, replayField, type FieldState } from '../world/field';
import { paintField } from './field-art';
import { stagePitch } from '../world/stage';
import type { SceneUI } from './scene';

export class FieldActivity {
  private g?: Phaser.GameObjects.Graphics;
  private hash = '';
  private rev = -1;
  private elapsed = 0;
  private pending = false;
  private frame = -1;
  private q?: FieldState;
  private beat = -1;
  private floor?: { x: number; y: number };

  constructor(private scene: Phaser.Scene, private world: WorldStore, private ui: SceneUI) {}

  reset() {
    // WorldScene destroys its children when it repaints the region.
    this.g = undefined;
    this.hash = '';
    this.rev = -1;
    this.q = undefined;
  }

  tick(delta: number, playing: boolean, now: number) {
    const state = this.world.state, region = this.world.catalog.get(state.player.region);
    const spec = region.episode?.field, hash = region.contentHash;
    if (!hash || !spec) return;
    const row = state.fields?.[hash], revision = row?.count ?? 0;
    const frame = Math.floor(now / 360) % 4, changed = this.hash !== hash || this.rev !== revision;
    if (changed) {
      this.hash = hash;
      this.rev = revision;
      this.elapsed = 0;
      this.beat = -1;
      this.q = replayField(spec, row);
      const { x, y } = state.player;
      this.floor = { x, y };
      if (playing && row && !this.q.seated)
        this.ui.fieldTone(this.q.lamp === 'left' ? 1 :
          this.q.lamp === 'right' || this.q.started && this.q.pattern[this.q.beat] === 'high' ? 4 : 2, 60);
    }
    const activity = this.q!;
    if (frame !== this.frame || changed) {
      this.frame = frame;
      this.g ??= this.scene.add.graphics().setDepth(5);
      paintField(this.g, spec, activity, frame);
    }
    if (this.pending || !playing || document.hidden || !fieldOpen(state, region) ||
        !activity.seated && !activity.started) return;
    if (activity.seated && this.floor && (this.floor.x !== state.player.x || this.floor.y !== state.player.y)) {
      this.perform('leave');
      return;
    }
    // Do not credit background time or replay missed notes after a stall.
    this.elapsed += Math.min(delta, 150);
    if (activity.seated) {
      const beat = Math.floor(this.elapsed / 235);
      if (beat !== this.beat && beat < 8) {
        this.beat = beat;
        const tick = activity.music * 8 + beat;
        this.ui.fieldTone(stagePitch(tick), beat % 4 === 0 ? 55 : 67);
        if (beat === 0) this.ui.fieldTone((stagePitch(tick) + 2) % 5, 48);
      }
      if (this.elapsed >= 1880) this.perform('phrase');
    } else if (this.elapsed >= fieldWindow(activity)) {
      this.perform(activity.show < 2 ? 'model' : 'pulse');
    }
  }

  manual(action: 'help' | 'strike') {
    if (this.q?.seated) { this.perform('leave'); return true; }
    if (this.q?.started) {
      if (this.q.show >= 2) this.perform(action);
      return true;
    }
    return false;
  }

  private perform(key: string) {
    if (this.pending) return;
    this.pending = true;
    const { hash, rev, elapsed } = this;
    this.world.perform(draft => draft.fieldBeat(key, hash, rev, elapsed))
      .then(result => { if (!result.ok || key !== 'phrase') this.ui.toast(result.text); })
      .catch(() => this.ui.toast('没能记下这一拍。请先检查存档。'))
      .finally(() => { this.pending = false; });
  }
}
