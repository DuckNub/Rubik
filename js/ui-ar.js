import { soundFX } from './cube.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 20; // r = 20 -> 125.6637

/**
 * ArUiController — Air-Touch Virtual Hand Cursor & Bottom HUD Dock Interaction.
 * Locks Rubik interactions while hovering the bottom dock and triggers button.click()
 * after a 0.6s SVG dwell charge OR immediate pinch gesture over any button.
 */
export class ArUiController {
  constructor(options = {}) {
    this.dockEl = document.getElementById(options.dockId || 'hud-bottom-dock');
    this.cursorEl = document.getElementById(options.cursorId || 'hand-cursor');
    this.ringEl = document.getElementById(options.ringId || 'cursor-ring-progress');
    this.buttons = Array.from(document.querySelectorAll('.ar-btn'));

    this.dwellDuration = options.dwellDuration ?? 0.6; // 0.6 seconds to trigger air-click
    this.cooldownDuration = 0.65;

    this.hoveredBtn = null;
    this.hoverElapsed = 0;
    this.cooldownTimer = 0;
    this.prevPinch = false;
  }

  _setCursorProgress(ratio) {
    if (!this.ringEl) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const offset = RING_CIRCUMFERENCE * (1 - clamped);
    this.ringEl.style.strokeDashoffset = offset.toFixed(2);
  }

  _clearHover() {
    if (this.hoveredBtn) {
      this.hoveredBtn.classList.remove('ar-hover');
      this.hoveredBtn = null;
    }
    this.hoverElapsed = 0;
    this._setCursorProgress(0);
  }

  _findButtonAt(x, y) {
    for (const btn of this.buttons) {
      const rect = btn.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        return btn;
      }
    }
    return null;
  }

  _isInsideDock(x, y) {
    if (!this.dockEl) return false;
    const rect = this.dockEl.getBoundingClientRect();
    // Add slight top padding (14px) so approaching fingers smoothly enter UI_HOVER state
    return (
      x >= rect.left - 8 &&
      x <= rect.right + 8 &&
      y >= rect.top - 14 &&
      y <= rect.bottom + 8
    );
  }

  /**
   * Updates cursor position, button hover charge ring, and returns true if the
   * index finger is currently inside the bottom HUD toolbar region.
   */
  update(indexScreenPos, isPinch, dt) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - safeDt);
    }

    if (!indexScreenPos) {
      if (this.cursorEl) {
        this.cursorEl.classList.remove('visible', 'pinching');
      }
      this._clearHover();
      this.prevPinch = false;
      return false;
    }

    const { x, y } = indexScreenPos;

    // Position virtual air-touch cursor smoothly
    if (this.cursorEl) {
      this.cursorEl.classList.add('visible');
      this.cursorEl.classList.toggle('pinching', Boolean(isPinch));
      this.cursorEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }

    const insideDock = this._isInsideDock(x, y);
    const targetBtn = insideDock ? this._findButtonAt(x, y) : null;

    if (!targetBtn) {
      this._clearHover();
      this.prevPinch = Boolean(isPinch);
      return insideDock;
    }

    if (this.hoveredBtn !== targetBtn) {
      this._clearHover();
      this.hoveredBtn = targetBtn;
      this.hoveredBtn.classList.add('ar-hover');
    }

    if (this.cooldownTimer > 0) {
      this._setCursorProgress(0);
      this.prevPinch = Boolean(isPinch);
      return true;
    }

    this.hoverElapsed += safeDt;
    const progress = this.hoverElapsed / this.dwellDuration;
    this._setCursorProgress(progress);

    const pinchTriggered = Boolean(isPinch) && !this.prevPinch;
    const dwellTriggered = progress >= 1.0;

    if (pinchTriggered || dwellTriggered) {
      const btnToClick = this.hoveredBtn;
      this.cooldownTimer = this.cooldownDuration;
      this.hoverElapsed = 0;
      this._setCursorProgress(0);
      soundFX.playBeep();
      btnToClick.click();
    }

    this.prevPinch = Boolean(isPinch);
    return true;
  }
}