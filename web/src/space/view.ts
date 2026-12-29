import { canvasTaps } from './gestures';
import type { TourFrame } from './tour';
import { reactionFlow } from './reaction-flow';
import * as T from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { assemblyDetail } from './assemblies';
import { detailLayer } from './detail';
import { dimensions, handheld, type Preset } from './resolution';
import { showStructure } from './structure';
import { Display } from './display';
import { Medium } from './medium';
import { Exterior } from './exterior';
import { microscopy } from './lighting';
import { cutPlaneState, microscopyEnvironment } from './optics';
import { Anatomy, type Motion } from './anatomy';
import { atlas, parts, type Part } from './catalog';
import type { TracerGuide } from './tracer-guide';

const V = T.Vector3;
const fov = 31;
const half = Math.tan((fov * Math.PI) / 360);
const center = new V(0.21, 0.05, 0);
// Landscape eye distances in µm, scaled for the narrow dimension below.
const focusRanges: Partial<Record<Part, number>> = {
  mitochondria: 1.38,
  lipids: 1.06,
  peroxisomes: 0.94,
  golgi: 2.94,
  vesicles: 0.96,
  ribosomes: 1.32,
  nucleus: 3.46,
  er: 1.94,
  envelope: 2.24,
  actin: 1.85,
};

// Rendering and controls own no physical clock. All model changes arrive in draw().
export class View {
  private readonly scene = new T.Scene();
  private readonly sun = new T.DirectionalLight(0xffe4ca, 2.87);
  private readonly direct = this.sun.clone();
  private readonly medium = new Medium();
  private readonly envMap = microscopyEnvironment();
  private readonly haze = new T.Fog(0x050d1e, 10, 14);
  private readonly cell = new Anatomy();
  private readonly resolveAssemblies = assemblyDetail(this.cell.root);
  private readonly camera = new T.PerspectiveCamera(fov, 1, 0.035, 140);
  private readonly controls: OrbitControls;
  private readonly region = new T.Vector4(0, 0, 1, 1);
  private readonly tags = new Map<Part, HTMLButtonElement>();
  private readonly leaders = document.querySelector<SVGSVGElement>('#leaders')!;
  private micronsPerUnit = 1;
  private budRadius = 0.31;
  private readonly exterior = new Exterior();
  private readonly cast = new T.Raycaster();
  private readonly element = document.querySelector<HTMLCanvasElement>('#cell')!;
  private readonly view = document.getElementById('view')!;
  private readonly scale = document.getElementById('scale')!;
  private readonly display = new Display<
    [distance: number, anatomy: boolean, sem: boolean, stained: boolean]
  >(
    this.element,
    (renderer, gpu) => {
      if (gpu) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFShadowMap;
        return microscopy(renderer, this.scene, this.camera, this.region);
      }
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.toneMappingExposure = 1.08;
      return { render: () => renderer.render(this.scene, this.camera), dispose() {} };
    },
    () => {
      this.changed = true;
    },
    (cause) => this.failure(cause),
    !handheld,
  );
  readonly budget = this.display.budget;
  private density = 0;
  private sizedBackend = '';
  private w = 0;
  private h = 0;
  private height = 5.82;
  private fit = 1;
  private framed = true;
  private refocus?: { start: T.Vector3; distance: number; elapsed: number; part: Part };
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private lastClip = 0.58;
  private picked: Part = 'mitochondria';
  private hidden = new Set<Part>();
  private get field() {
    return !!this.guide;
  }
  private stained = false;
  private changed = true;
  private showLabels = true;
  get reason() {
    return this.display.reason;
  }
  get backend() {
    return this.display.backend;
  }

  constructor(
    select: (part: Part, focus?: boolean) => void,
    private readonly guide?: TracerGuide,
  ) {
    this.applyLayers();
    this.scene.add(this.cell.root, this.exterior.root, this.medium.motes);
    this.scene.fog = this.haze;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.39;

    // Darkfield microscopy studio lighting rig + localized colored organelle
    // bounce lights (warm mitochondrial respiration glow, royal-violet nuclear
    // cavity illumination, and oceanic aquamarine vacuole caustic scatter).
    const fill = new T.HemisphereLight(0x8cd6ff, 0x3b1d5a, 0.2);
    const sun = this.sun;
    sun.position.set(-4.2, 5.7, 3.5);
    this.direct.position.copy(sun.position);
    this.direct.visible = handheld;
    sun.visible = !handheld;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(handheld ? 1024 : 4096);
    Object.assign(sun.shadow.camera, {
      left: -4,
      right: 6,
      top: 6,
      bottom: -4,
      near: 0.5,
      far: 16,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.00028;
    sun.shadow.normalBias = 0.0085;
    sun.shadow.radius = 3.2;
    sun.shadow.intensity = 0.85;

    const rim = new T.DirectionalLight(0x75caff, 1.85);
    rim.position.set(2.1, -0.9, -3.1);

    const mitoGlow = new T.PointLight(0xff9c51, 0.54, 2.5, 1.17);
    mitoGlow.position.set(-1.45, -0.95, 1.46);
    const nucGlow = new T.PointLight(0xca96ff, 0.41, 2.32, 1.36);
    nucGlow.position.set(-0.56, 0.32, 0.68);
    const vacGlow = new T.PointLight(0x28e8f2, 0.42, 2.5, 1.6);
    vacGlow.position.set(0.86, -0.52, 0.58);
    this.scene.add(mitoGlow, nucGlow, vacGlow, fill, sun, rim, this.direct);

    this.camera.position.set(0.21, 0.05, 11);
    const controls = (this.controls = new OrbitControls(this.camera, this.element));
    controls.enablePan = true;
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.minDistance = 0.38;
    controls.zoomToCursor = true;
    controls.maxDistance = 60;
    controls.target.copy(center);
    controls.autoRotateSpeed = 0.7;
    controls.zoomSpeed = 0.92;
    controls.addEventListener('change', () => {
      this.changed = true;
    });
    controls.addEventListener('start', () => {
      this.refocus = undefined;
      this.framed = false;
    });
    for (const part of parts) {
      const b = document.createElement('button');
      // Wait for the first projection. Stacking every backdrop blur at
      // the origin can stall WebKit's compositor before the first frame.
      b.hidden = true;
      b.textContent = atlas[part][0];
      b.style.setProperty('--tint', atlas[part][1]);
      b.dataset.part = part;
      b.onclick = () => select(part);
      b.ondblclick = () => this.focus();
      this.tags.set(part, b);
      document.getElementById('tags')!.append(b);
    }
    const doubleTap = (event: MouseEvent) => {
      if (!this.cell.root.visible) {
        if (this.controls.getDistance() > 5) this.zoom(1);
        else this.home();
        return;
      }
      const part = this.hit(event);
      if (part) {
        select(part, true);
        this.focus();
      } else this.home();
    };
    let lastTouch = -Infinity;
    canvasTaps(this.element, (event, focus) => {
      if (event.pointerType === 'touch') lastTouch = event.timeStamp;
      if (focus) doubleTap(event);
      else if (this.cell.root.visible) {
        const part = this.hit(event);
        if (part) select(part);
      }
    });
    this.element.addEventListener('dblclick', (event) => {
      if (event.timeStamp - lastTouch > 500) doubleTap(event);
    });
    this.element.addEventListener('keydown', (e) => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
          controls.rotateUp(e.key === 'ArrowUp' ? 0.18 : -0.18);
        else controls.rotateLeft(e.key === 'ArrowLeft' ? 0.18 : -0.18);
      }
      if (e.key === '+' || e.key === '=') this.zoom(1);
      if (e.key === '-') this.zoom(-1);
      if (e.key === 'Home') this.home();
    });
  }

  private hit(event: MouseEvent) {
    const r = this.element.getBoundingClientRect();
    this.cast.setFromCamera(
      new T.Vector2(
        ((event.clientX - r.x) / r.width) * 2 - 1,
        1 - ((event.clientY - r.y) / r.height) * 2,
      ),
      this.camera,
    );
    let closest = Infinity;
    let chosen: Part | undefined;
    for (const part of parts) {
      const group = this.cell.layers[part];
      if (!group.visible) continue;
      // Three's recursive raycast includes hidden descendants (e.g. a
      // previously resolved close-up). Only test displayed meshes.
      const meshes: T.Object3D[] = [];
      group.traverseVisible((node) => {
        if (node instanceof T.Mesh && this.camera.layers.test(node.layers)) meshes.push(node);
      });
      const result = this.cast
        .intersectObjects(meshes, false)
        .find((h) => !this.cell.root.enabled || this.cell.cut.distanceToPoint(h.point) >= 0);
      if (!result) continue;
      const distance = result.distance + (part === 'envelope' ? 10 : part === 'ribosomes' ? 5 : 0);
      if (distance < closest) {
        closest = distance;
        chosen = part;
      }
    }
    return chosen;
  }

  async init() {
    await this.display.init();
    this.resize();
    this.home();
  }

  private failure = (e: unknown) => {
    const box = document.getElementById('error')!;
    box.hidden = false;
    box.textContent = 'Renderer unavailable · ' + String(e);
  };
  get structureNote() {
    if (this.field) return 'Only resolution changes in this view';
    if (!this.cell.root.visible) return 'SEM changes resolution only';
    return undefined;
  }
  setQuality(quality: Preset, limitResolution: boolean) {
    this.budget.select(quality, limitResolution);
    this.refreshQuality();
  }
  refreshQuality() {
    this.direct.visible = handheld && this.budget.quality === 'eco';
    this.sun.visible = !this.direct.visible;
    this.applyLayers();
    // Resize at the start of the next draw. Resizing here would clear
    // the frame that just triggered an Auto adjustment.
    this.density = 0;
  }

  private size(still = false) {
    return this.display.size(
      { width: this.view.clientWidth, height: this.view.clientHeight },
      still,
    );
  }

  capture(progress: (fraction: number) => void, signal: AbortSignal) {
    return this.display.capture(
      {
        target: this.size(true),
        quality: this.budget.quality,
        camera: this.camera,
        background: this.scene.background as T.Texture,
        region: this.region,
        frame: (h) => this.frameArguments(h),
      },
      progress,
      signal,
    );
  }

  private resize() {
    const w = this.view.clientWidth,
      h = this.view.clientHeight;
    if (!w || !h) return;
    const layoutChanged = this.w !== w || this.h !== h;
    if (!layoutChanged && this.density === devicePixelRatio && this.sizedBackend === this.backend)
      return;
    this.density = devicePixelRatio;
    this.sizedBackend = this.backend;
    const target = this.size();
    this.display.resize(target);
    document.getElementById('live-size')!.textContent = dimensions(target);
    document.getElementById('still-size')!.textContent = dimensions(this.size(true));
    this.changed = true;
    if (!layoutChanged) return;
    this.w = w;
    this.h = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.scene.background = this.medium.resize(w, h);
    this.height = document.body.classList.contains('expanded')
      ? Math.max(5.19, (7.18 * h) / w)
      : Math.max(h < 400 ? 5.8 : 5.46, ((w < 650 ? 6.5 : 7.84) * h) / w);
    // Leave space above the tool strip on short portrait screens.
    if (handheld && h > w) this.height = Math.max(this.height, (4.85 * h) / Math.max(1, h - 170));
    if (this.framed) this.frame();
  }
  private frame() {
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(center);
    this.controls.target.x += (this.fit - 1) * 1.98;
    this.controls.target.y += (this.fit - 1) * 1.28;
    if (this.w < 650) this.controls.target.y -= 0.14;
    if (handheld && this.h > this.w && this.h < 500)
      this.controls.target.y -= (25 * this.height) / this.h;
    this.camera.position
      .copy(this.controls.target)
      .addScaledVector(direction, (this.height * this.fit) / (2 * half));
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = damping;
    this.changed = true;
  }
  home() {
    this.refocus = undefined;
    this.framed = true;
    this.camera.position.copy(this.controls.target).add(new V(-0.43, -0.41, 9.85));
    this.frame();
  }
  zoom(direction: number) {
    this.refocus = undefined;
    this.framed = false;
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    if (direction === 1) this.controls.dollyIn(1 / 1.28);
    else this.controls.dollyOut(1 / 1.28);
    this.controls.update();
    this.controls.enableDamping = damping;
  }
  focus() {
    this.framed = false;
    this.refocus = {
      start: this.controls.target.clone(),
      distance: this.controls.getDistance(),
      elapsed: 0,
      part: this.picked,
    };
    if (this.reducedMotion.matches) this.moveToFocus(1);
  }
  private moveToFocus(dt: number) {
    const f = this.refocus;
    if (!f) return;
    f.elapsed = Math.min(1, f.elapsed + dt / 0.72);
    const a = T.MathUtils.smootherstep(f.elapsed, 0, 1);
    const size = focusRanges[f.part] ?? 3.92;
    const targetDistance = size * Math.max(1, (1.04 * this.h) / this.w);
    const distance = f.distance * (targetDistance / f.distance) ** a;
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.lerpVectors(f.start, this.cell.anchor(f.part), a);
    this.camera.position.copy(this.controls.target).addScaledVector(direction, distance);
    if (f.elapsed >= 1) this.refocus = undefined;
    this.changed = true;
  }
  private placeCamera({ from, to, blend }: TourFrame) {
    this.refocus = undefined;
    this.framed = false;
    const anchor = (part?: Part) => (part ? this.cell.anchor(part) : center);
    this.controls.target.lerpVectors(anchor(from.part), anchor(to.part), blend);
    const yaw = T.MathUtils.lerp(from.yaw, to.yaw, blend);
    const pitch = T.MathUtils.lerp(from.pitch, to.pitch, blend);
    const range = from.range * (to.range / from.range) ** blend;
    this.camera.position
      .setFromSphericalCoords(range, Math.PI / 2 - pitch, yaw)
      .add(this.controls.target);
    this.changed = true;
  }
  spin(value: boolean) {
    this.controls.autoRotate = value;
  }
  sem(active: boolean) {
    this.refocus = undefined;
    this.cell.root.visible = !active;
    this.controls.minDistance = active ? 3.1 : 0.38;
    if (active) {
      if (this.controls.getDistance() < 5 || this.controls.target.length() > 1) this.home();
    }
    this.changed = true;
  }
  labels(value: boolean) {
    this.showLabels = value;
    this.changed = true;
  }
  section(active: boolean, depth: number) {
    this.cell.root.enabled = active;
    this.lastClip = depth;
    this.changed = true;
  }
  opacity(alpha: number) {
    this.cell.opacity(alpha);
    this.exterior.opacity(alpha);
    this.changed = true;
  }
  stain(active: boolean) {
    this.stained = active;
    const enabled = active && !this.field;
    this.cell.stains.show(enabled ? this.picked : undefined);
    this.changed = true;
  }
  private applyLayers() {
    showStructure(this.camera, this.field ? 'eco' : this.budget.quality);
    if (this.field || this.budget.constrained) this.camera.layers.disable(detailLayer);
    else this.camera.layers.enable(detailLayer);
  }

  selection(id: Part, hidden: Set<Part>) {
    if (this.refocus && (id !== this.refocus.part || hidden.has(id))) this.refocus = undefined;
    this.picked = id;
    this.hidden = hidden;
    this.applyLayers();
    this.stain(this.stained);
    this.cell.visibility(hidden, this.field);
    this.changed = true;
  }
  private project(p: T.Vector3) {
    const q = p.clone().project(this.camera);
    return {
      x: ((q.x + 1) * this.w) / 2,
      y: ((1 - q.y) * this.h) / 2,
      visible: q.z >= -1 && q.z <= 1,
    };
  }
  private annotate() {
    const { w, h } = this;
    const pixel = h / (2 * half * this.controls.getDistance());
    const pixelsPerMicron = pixel / this.micronsPerUnit;
    const um =
      [2, 1, 0.5, 0.25, 0.1, 0.05, 0.025, 0.01, 0.005].find((v) => v * pixelsPerMicron <= 95) ??
      0.005;
    this.scale.querySelector('span')!.textContent = um + ' µm';
    this.scale.querySelector('b')!.style.width = um * pixelsPerMicron + 'px';
    if (!this.cell.root.visible) {
      for (const tag of this.tags.values()) tag.hidden = true;
      this.leaders.replaceChildren();
      return;
    }
    const origin = this.project(new V());
    const lines: string[] = [];
    const mobile = w < 650;
    const site = this.cell.activeSite;
    const marker =
      site && (!this.cell.root.enabled || this.cell.cut.distanceToPoint(site.position) >= 0)
        ? this.project(site.position)
        : undefined;
    const overlay =
      marker?.visible &&
      site?.activity &&
      marker.x >= 0 &&
      marker.x <= w &&
      marker.y >= 0 &&
      marker.y <= h;
    if (this.guide) {
      this.guide.annotate(
        this.showLabels,
        lines,
        (p) => {
          const q = this.project(p);
          if (this.cell.root.enabled && this.cell.cut.distanceToPoint(p) < 0) q.visible = false;
          return q;
        },
        w,
        h,
        pixel,
      );
    }
    const visible: Part[] = ['nucleus', 'vacuole', 'er', 'mitochondria', 'golgi', 'bud'];
    if (!visible.includes(this.picked)) visible.push(this.picked);
    const free: [number[], number[]] = [[], []];
    for (const [part, tag] of this.tags) {
      const p = this.cell.anchor(part);
      const q = this.project(p);
      tag.hidden =
        this.field ||
        !this.showLabels ||
        !visible.includes(part) ||
        this.hidden.has(part) ||
        !this.cell.layers[part].visible ||
        !q.visible ||
        q.x < 4 ||
        q.y < 4 ||
        q.x > w - 4 ||
        q.y > h - 4 ||
        (this.cell.root.enabled && this.cell.cut.distanceToPoint(p) < 0) ||
        (mobile && !['bud', 'nucleus', 'vacuole', 'mitochondria', this.picked].includes(part));
      if (tag.hidden) continue;
      tag.classList.toggle('active', this.picked === part);
      const left = q.x < origin.x,
        sign = left ? -1 : 1;
      const labelW = tag.offsetWidth;
      const room = free[left ? 0 : 1];
      const ySign = q.y < origin.y ? -1 : 1;
      const minY = mobile ? 105 : left ? 123 : 82;
      const maxY = h - (mobile ? 129 : 58);
      const targetY =
        part === 'golgi'
          ? origin.y - 0.38 * pixel
          : part === 'bud'
            ? q.y - 0.46 * pixel
            : origin.y + (q.y - origin.y) * 1.32 + ySign * pixel * 0.28;
      let y = Math.min(maxY, Math.max(minY, targetY));
      for (let i = 0; i < 5 && room.some((b) => Math.abs(b - y) < 32); i++)
        y += (y > h * 0.66 ? -1 : 1) * 34;
      const rightLimit = w - labelW - 8;
      const leftLimit =
        innerHeight <= 490 && w > h ? 102 : mobile ? 5 : Math.abs(y - h / 2) < 173 ? 83 : 12;
      const reach =
        part === 'bud'
          ? pixel * (2.48 + this.budRadius * 3.9)
          : pixel * (Math.abs(y - origin.y) < pixel * 1.4 ? 2.85 : 2.32);
      const x = left
        ? Math.max(leftLimit, origin.x - reach - labelW)
        : Math.min(rightLimit, Math.max(origin.x + reach, q.x + 42));
      const endX = left ? x + labelW : x;
      if (
        maxY < minY ||
        ((endX - q.x) * sign < 10 && (!mobile || Math.abs(y - q.y) < 24)) ||
        y > maxY ||
        y < minY ||
        room.some((b) => Math.abs(b - y) < 27)
      ) {
        tag.hidden = true;
        continue;
      }
      if (overlay && Math.abs(marker.y - y) < 83 && Math.abs(endX - marker.x) < 230) {
        tag.hidden = true;
        continue;
      }
      room.push(y);
      tag.style.left = x + 'px';
      tag.style.top = y - 12.5 + 'px';
      const tint = atlas[part][1];
      const active = this.picked === part;
      const corner = endX - sign * Math.min(38, Math.abs(q.x - endX) * 0.4);
      lines.push(
        '<path d="M' +
          q.x +
          ' ' +
          q.y +
          ' L' +
          corner +
          ' ' +
          y +
          ' H' +
          endX +
          '" stroke="' +
          (active ? tint : '#cce7ff') +
          '" stroke-opacity="' +
          (active ? '.78' : '.46') +
          '" stroke-width="' +
          (active ? '1.35' : '1') +
          '" fill="none"/><circle cx="' +
          q.x +
          '" cy="' +
          q.y +
          '" r="' +
          (active ? '6.2' : '5') +
          '" fill="none" stroke="' +
          tint +
          '" stroke-opacity="' +
          (active ? '.55' : '.28') +
          '"/><circle data-anchor="' +
          part +
          '" cx="' +
          q.x +
          '" cy="' +
          q.y +
          '" r="3" fill="' +
          tint +
          '" stroke="#071828" stroke-width="1.2"/>',
      );
    }
    this.leaders.innerHTML = lines.join('');
    if (!marker?.visible) return;
    if (overlay && site?.activity) {
      reactionFlow(this.leaders, marker, w, h, site.activity.reaction, site.activity.flow);
    } else if (!site?.activity) {
      for (const radius of this.field ? [10, 13] : [16, 20]) {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', String(marker.x));
        circle.setAttribute('cy', String(marker.y));
        circle.setAttribute('r', String(radius));
        circle.setAttribute('stroke', radius === 16 ? '#fff' : '#fff8');
        circle.setAttribute('stroke-width', radius === 16 ? '2' : '1');
        circle.setAttribute('fill', 'none');
        this.leaders.append(circle);
      }
    }
  }

  draw(dt: number, motion?: Motion, tour?: TourFrame) {
    this.resize();
    if (motion) {
      this.cell.update(motion);
      this.micronsPerUnit = motion.micronsPerUnit ?? 1;
      this.budRadius = motion.interpolatedBudRadius ?? motion.budRadius;
      this.exterior.update(motion.budRadius, motion.separation);
      const fit = 1 + Math.max(0, this.budRadius - 0.31) * 0.73 + motion.separation * 0.18;
      if (this.fit !== fit && this.framed) {
        this.fit = fit;
        this.frame();
      } else this.fit = fit;
      this.changed = true;
      this.guide?.paint(this.cell);
    }
    if (tour) this.placeCamera(tour);
    else this.moveToFocus(dt);
    this.controls.update(dt);
    if (!this.changed) return false;
    this.changed = false;
    this.camera.updateMatrixWorld();
    const normal = this.camera.getWorldDirection(new V());
    this.cell.cut.set(normal, this.lastClip);
    cutPlaneState.active.value = this.cell.root.enabled ? 1 : 0;
    cutPlaneState.plane.value.set(normal.x, normal.y, normal.z, this.lastClip);
    this.cell.volume.mesh.quaternion.copy(this.camera.quaternion);
    const distance = this.camera.position.length();
    this.view.classList.toggle('macro', this.controls.getDistance() < 7.8);
    this.haze.near = Math.max(0.1, distance - 0.96);
    this.haze.far = distance + 2.48;
    const sem = !this.cell.root.visible;
    const open =
      !sem &&
      !this.stained &&
      !this.field &&
      !this.cell.root.enabled &&
      !this.hidden.has('bud') &&
      !this.hidden.has('envelope');
    this.medium.update(
      this.controls.getDistance(),
      !sem && !this.field && !this.stained && !this.budget.constrained,
      motion?.flow,
    );
    this.exterior.display(sem ? 'sem' : open ? 'open' : 'hidden');
    this.cell.continuousWall(open);
    this.scene.environmentIntensity = sem ? 0 : this.stained && !this.field ? 0.18 : 0.39;
    this.scene.backgroundIntensity = sem ? 0.025 : this.stained && !this.field ? 0.12 : 1;
    if (!this.render()) return false;
    this.annotate();
    return true;
  }

  private frameArguments(height: number) {
    const sem = !this.cell.root.visible;
    if (!sem && !this.field) {
      this.cell.resolveDetail(this.camera, height);
      this.resolveAssemblies(this.camera, height);
    }
    return [this.controls.getDistance(), !this.field && !sem, sem, this.stained] as const;
  }

  private render() {
    return this.display.draw(...this.frameArguments(this.element.height));
  }
}
