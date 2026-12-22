// 図を動かす・拡大する。指やタッチパッドに1対1で付いてきて、離した時の速さを引き継ぎ、いつでも途中で止められる
import type { Point } from "./types.ts";

export interface Pose extends Point { z: number }
interface Limits { min: number; max: number }
interface Hooks { moved: () => void; still: () => boolean; /** マウスのドラッグで図を動かすか。動かさない時も、指と中ボタンでは動かせる */ grips: () => boolean; /** 指で触っても、図を動かさずに中へ任せる所 */ leaves?: (target: Element) => boolean }

const SLOP = 4;
const INTERACTIVE = "a, button, label, input, [popover], [data-slot=popover-content], [data-slot=segmented-control]";
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** 触っている画面の中に、その向きへまだ送れる所があるか */
const scrolls = (e: WheelEvent) => {
  const path = e.composedPath().filter((n) => n instanceof HTMLElement);
  const edge = path.findIndex((n) => n.hasAttribute("data-touched"));
  return path.slice(0, Math.max(0, edge)).some((n) => {
    const { overflowX, overflowY } = getComputedStyle(n);
    const room = (at: number, size: number, all: number, by: number) => (by < 0 ? at > 0 : by > 0 && at + size < all - 1);
    return (/auto|scroll/.test(overflowY) && room(n.scrollTop, n.clientHeight, n.scrollHeight, e.deltaY)) || (/auto|scroll/.test(overflowX) && room(n.scrollLeft, n.clientWidth, n.scrollWidth, e.deltaX));
  });
};

export class Camera {
  pose: Pose = { x: 0, y: 0, z: 1 };
  /** 直前の押下が、図を動かすためのものだったか。続く click を無視するのに使う */
  dragged = false;
  #speed: Pose = { x: 0, y: 0, z: 0 };
  #running = 0;
  #fingers = new Map<number, Point>();
  #trail: (Point & { t: number })[] = [];
  #pinch?: { gap: number; z: number };
  readonly #view: HTMLElement;
  readonly #world: HTMLElement;
  readonly #limits: Limits;
  readonly #hooks: Hooks;

  constructor(view: HTMLElement, world: HTMLElement, limits: Limits, hooks: Hooks) {
    this.#view = view;
    this.#world = world;
    this.#limits = limits;
    this.#hooks = hooks;
    this.#listen();
  }

  /** すぐにその位置へ */
  set(pose: Partial<Pose>) {
    this.stop();
    this.#place({ ...this.pose, ...pose });
  }
  /** ばねで近づく。動いている途中に呼んでも、今の位置と速さから続ける */
  glide(to: Partial<Pose>) {
    const goal = this.#within({ ...this.pose, ...to });
    if (calm.matches) return this.set(goal);
    cancelAnimationFrame(this.#running);
    const omega = 2 * Math.PI / 0.32;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const next = { ...this.pose };
      let rest = true;
      for (const k of ["x", "y", "z"] as const) {
        // 臨界減衰なので、行き過ぎない
        const off = this.pose[k] - goal[k];
        const pull = (this.#speed[k] + omega * off) * dt;
        const fade = Math.exp(-omega * dt);
        next[k] = goal[k] + (off + pull) * fade;
        this.#speed[k] = (this.#speed[k] - omega * pull) * fade;
        if (Math.abs(next[k] - goal[k]) > (k === "z" ? 0.001 : 0.3)) rest = false;
      }
      this.#place(rest ? goal : next);
      if (rest) this.stop();
      else this.#running = requestAnimationFrame(tick);
    };
    this.#running = requestAnimationFrame(tick);
  }
  stop() {
    cancelAnimationFrame(this.#running);
    this.#running = 0;
    this.#speed = { x: 0, y: 0, z: 0 };
  }
  /** その点の下にある物を動かさずに大きさを変えた姿 */
  zoomed(z: number, at: Point): Pose {
    const next = Math.min(this.#limits.max, Math.max(this.#limits.min, z));
    const by = next / this.pose.z;
    return { x: at.x - (at.x - this.pose.x) * by, y: at.y - (at.y - this.pose.y) * by, z: next };
  }

  /** 図を見失わないように、端が少しは残る所で止める */
  #within({ x, y, z }: Pose): Pose {
    const { offsetWidth: w, offsetHeight: h } = this.#world;
    const { clientWidth, clientHeight } = this.#view;
    const keep = 120;
    return { x: Math.min(clientWidth - keep, Math.max(keep - w * z, x)), y: Math.min(clientHeight - keep, Math.max(keep - h * z, y)), z };
  }
  #place(pose: Pose) {
    this.pose = this.#within(pose);
    this.#world.style.transform = `translate(${this.pose.x}px, ${this.pose.y}px) scale(${this.pose.z})`;
    this.#world.style.setProperty("--z", String(this.pose.z));
    this.#hooks.moved();
  }
  #at(e: { clientX: number; clientY: number }): Point {
    const box = this.#view.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }
  #inside(e: Event) { return e.target instanceof Element && this.#view.contains(e.target) && !e.target.closest("[popover]"); }

  #listen() {
    const view = this.#view;
    // タッチパッドで広げる・つまむ動きは、Chrome と Firefox では ctrl の付いた wheel、Safari と Mac アプリでは gesture で届く。
    // パネルの上でも、ページごと拡大されないように止める
    window.addEventListener("wheel", (e) => {
      const pinching = e.ctrlKey || e.metaKey;
      const mine = this.#inside(e) && !this.#hooks.still();
      if (mine && !pinching && scrolls(e)) return;
      if (pinching || mine) e.preventDefault();
      if (!mine) return;
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (pinching) this.set(this.zoomed(this.pose.z * Math.exp(-Math.max(-30, Math.min(30, e.deltaY * unit)) / 100), this.#at(e)));
      else {
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        this.set({ x: this.pose.x - dx * unit, y: this.pose.y - dy * unit });
      }
    }, { passive: false });
    let from = 1;
    for (const kind of ["gesturestart", "gesturechange"]) window.addEventListener(kind, (e) => {
      const { scale, clientX, clientY } = e as unknown as { scale: number; clientX: number; clientY: number };
      e.preventDefault();
      // 指で触る端末では、下の pointer が同じ動きを受け取る
      if (this.#fingers.size || !this.#inside(e) || this.#hooks.still()) return;
      if (kind === "gesturestart") from = this.pose.z;
      this.set(this.zoomed(from * scale, this.#at({ clientX, clientY })));
    }, { passive: false });

    // コメント中は、画面の上の pointerdown がここまで届かないので、先に受け取って戻す
    window.addEventListener("pointerdown", () => { if (this.#fingers.size === 0) this.dragged = false; }, true);
    view.addEventListener("pointerdown", (e) => {
      if (e.button > 1 || this.#hooks.still() || !(e.target instanceof Element) || e.target.closest(INTERACTIVE)) return;
      if (e.button === 0 && !this.#hooks.grips() && (e.pointerType === "mouse" || this.#hooks.leaves?.(e.target))) return;
      // 画面の中の入力欄と、自分でドラッグを受ける要素は、画面に任せる
      if (e.defaultPrevented || e.composedPath().some((n) => n instanceof HTMLElement && (n.isContentEditable || n.matches("input, textarea, select")))) return;
      this.stop();
      this.#fingers.set(e.pointerId, this.#at(e));
      this.#trail = [];
      this.#pinch = undefined;
    });
    window.addEventListener("pointermove", (e) => {
      const before = this.#fingers.get(e.pointerId);
      if (!before) return;
      const now = this.#at(e);
      if (!this.dragged) {
        if (this.#fingers.size === 1 && Math.hypot(now.x - before.x, now.y - before.y) < SLOP) return;
        this.dragged = true;
        view.setPointerCapture(e.pointerId);
        view.classList.add("dragging");
      }
      this.#fingers.set(e.pointerId, now);
      const [a, b] = [...this.#fingers.values()];
      if (a && b) {
        const gap = Math.hypot(a.x - b.x, a.y - b.y);
        this.#pinch ??= { gap, z: this.pose.z };
        const moved = this.zoomed(this.#pinch.z * gap / this.#pinch.gap, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        this.#place({ ...moved, x: moved.x + (now.x - before.x) / 2, y: moved.y + (now.y - before.y) / 2 });
        return;
      }
      this.#trail = [...this.#trail.filter((p) => e.timeStamp - p.t < 80), { ...now, t: e.timeStamp }];
      this.#place({ ...this.pose, x: this.pose.x + now.x - before.x, y: this.pose.y + now.y - before.y });
    });
    for (const kind of ["pointerup", "pointercancel"] as const) window.addEventListener(kind, (e) => {
      if (!this.#fingers.delete(e.pointerId)) return;
      this.#pinch = undefined;
      if (this.#fingers.size) return;
      view.classList.remove("dragging");
      const [first, last] = [this.#trail[0], this.#trail.at(-1)];
      this.#trail = [];
      if (!this.dragged || !first || !last || last.t === first.t || e.timeStamp - last.t > 60) return;
      // 離した時の速さで、止まる先を決める
      const throwing = (d: number) => d / (last.t - first.t) * 120;
      const [dx, dy] = [throwing(last.x - first.x), throwing(last.y - first.y)];
      if (Math.hypot(dx, dy) < 12) return;
      this.glide({ x: this.pose.x + dx, y: this.pose.y + dy });
    });
    // Tab で移った先が外にあると、ブラウザは枠の方を動かす。枠は動かさず、図を動かす
    view.addEventListener("scroll", () => view.scrollTo(0, 0));
  }
}
