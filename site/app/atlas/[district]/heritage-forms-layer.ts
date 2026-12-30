// MapLibre custom layer that draws the Old Town's Thai forms with three.js.
// Loaded only when the atlas zooms into Rattanakosin with Old Town 3D on
// (AtlasView imports this module lazily), so three.js never reaches a
// visitor who stays at city scale.
//
// Meshes merged by 250 m tile, one material, vertex colours, Lambert light. The specs
// come from /data/bkk-heritage-forms.json; the shapes from
// heritage-geometry.ts. No textures: tile courses on roofs and the relief on
// glazed prangs are drawn in the shader, and fade before they would shimmer.
import * as THREE from "three";
import type * as maplibregl from "maplibre-gl";
import { buildForm, ORIGIN, type FormSpec, type Mesh } from "./heritage-geometry.ts";
import { BAY_M, buildShophouse, GROUND_M, UPPER_M, type ShopForm } from "./shophouse-geometry.ts";

export const FORMS_LAYER_ID = "bkkx-heritage-forms";

/** Hand the main thread back every ~10 ms, so building the island's meshes
 *  never freezes a phone mid-gesture. */
async function buildInSlices(forms: FormSpec[]): Promise<Mesh[]> {
  const meshes: Mesh[] = [];
  let start = performance.now();
  for (const f of forms) {
    meshes.push(buildForm(f));
    if (performance.now() - start < 10) continue;
    await new Promise((resolve) => setTimeout(resolve, 0));
    start = performance.now();
  }
  return meshes;
}

/* One THREE renderer per map canvas. The landmark forms and the shophouses are
   separate MapLibre layers, but two renderers on one WebGL context would each
   cache state the other changes. */
const renderers = new WeakMap<object, THREE.WebGLRenderer>();
function rendererFor(m: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext): THREE.WebGLRenderer {
  let r = renderers.get(gl);
  if (!r) {
    r = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    r.autoClear = false;
    renderers.set(gl, r);
  }
  return r;
}

export type FormsTime = "sunrise" | "noon" | "sunset" | "night";
/* The atlas's four times of day, matched to getAmbientLight in AtlasView so
   the meshes and the extruded boxes stand in the same light. Sun direction is
   x east, y north, z up. */
const TIMES: Record<FormsTime, { sun: number; power: number; from: [number, number, number]; sky: number; ground: number; fill: number }> = {
  sunrise: { sun: 0xffcf9f, power: 3, from: [0.9, -0.3, 0.5], sky: 0xc9d4e6, ground: 0x6a5a50, fill: 1.5 },
  noon: { sun: 0xfff6e6, power: 3.1, from: [-0.45, -0.7, 1.3], sky: 0xdfe8f0, ground: 0x6b5f4a, fill: 1.75 },
  sunset: { sun: 0xffb58c, power: 3.1, from: [-0.9, -0.35, 0.5], sky: 0xd9c8d8, ground: 0x5e4f4c, fill: 1.45 },
  night: { sun: 0x93a6da, power: 0.8, from: [-0.4, -0.5, 1.2], sky: 0x6272a6, ground: 0x3a2f28, fill: 0.85 },
};
const rigs = new Set<{ sun: THREE.DirectionalLight; sky: THREE.HemisphereLight }>();
const night = { value: 0 };
let time: FormsTime = "noon";
function light(rig: { sun: THREE.DirectionalLight; sky: THREE.HemisphereLight }) {
  const t = TIMES[time];
  rig.sun.color.set(t.sun);
  rig.sun.intensity = t.power;
  rig.sun.position.set(...t.from).normalize();
  rig.sky.color.set(t.sky);
  rig.sky.groundColor.set(t.ground);
  rig.sky.intensity = t.fill;
}
/** Set the light on every forms layer; the caller repaints the map. */
export function setFormsTime(next: FormsTime) {
  time = next;
  night.value = next === "night" ? 1 : 0;
  rigs.forEach(light);
}
function lights(scene: THREE.Scene) {
  const rig = { sun: new THREE.DirectionalLight(), sky: new THREE.HemisphereLight() };
  scene.add(rig.sun, rig.sky);
  rigs.add(rig);
  light(rig);
}

const TILE_M = 250;
/** Group items by the 250 m square they stand in. */
function tiled<T>(items: T[], where: (item: T) => [number, number]): T[][] {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const [x, y] = where(item), key = `${Math.floor(x / TILE_M)},${Math.floor(y / TILE_M)}`;
    const cell = out.get(key);
    if (cell) cell.push(item);
    else out.set(key, [item]);
  }
  return [...out.values()];
}

export async function createFormsLayer(ml: typeof maplibregl, forms: FormSpec[]): Promise<maplibregl.CustomLayerInterface> {
  const origin = ml.MercatorCoordinate.fromLngLat([ORIGIN.lng, ORIGIN.lat], 0);
  const s = origin.meterInMercatorCoordinateUnits();
  // Local metres (x east, y north, z up) → Mercator (y grows south).
  const model = new THREE.Matrix4()
    .makeTranslation(origin.x, origin.y, origin.z)
    .scale(new THREE.Vector3(s, -s, s));

  let renderer: THREE.WebGLRenderer | null = null;
  let map: maplibregl.Map | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();

  // Build once, then one mesh per 250 m tile, so a street view draws its own
  // surroundings and not the whole island's half a million triangles.
  const meshes = await buildInSlices(forms);
  const geometries = tiled(meshes, (m) => [m.positions[0], m.positions[1]]).map((tile) => {
    const vertices = tile.reduce((n, m) => n + m.mats.length, 0);
    const positions = new Float32Array(vertices * 3), colors = new Uint8Array(vertices * 3), mats = new Uint8Array(vertices);
    let at = 0;
    for (const m of tile) {
      positions.set(m.positions, at * 3);
      for (let i = 0; i < m.colors.length; i++) colors[at * 3 + i] = Math.round(m.colors[i] * 255);
      mats.set(m.mats, at);
      at += m.mats.length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
    geometry.setAttribute("mat", new THREE.BufferAttribute(mats, 1));
    geometry.computeVertexNormals();
    return geometry;
  });
  // Faces are wound both ways and the Mercator flip mirrors them; draw both sides.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => "bkkx-forms";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float mat;\nvarying float vMat;\nvarying vec3 vLocal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMat = mat;\nvLocal = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vMat;\nvarying vec3 vLocal;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        // The palette is written in sRGB; light it in linear.
        diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2));
        if (vMat > 0.5) {
          // Courses every 0.3 m of height on tile, 0.55 m on glazed relief.
          float pitch = vMat > 1.5 ? 0.55 : 0.3;
          float f = vLocal.z / pitch;
          float w = fwidth(f);
          float line = smoothstep(0.62, 1.0, fract(f)) * (vMat > 1.5 ? 0.16 : 0.24);
          diffuseColor.rgb *= 1.0 - line * (1.0 - smoothstep(0.25, 0.7, w));
        }
        // Ground contact: the first metre and a half sits a little darker.
        diffuseColor.rgb *= 0.86 + 0.14 * smoothstep(0.0, 1.5, vLocal.z);`);
  };
  for (const g of geometries) scene.add(new THREE.Mesh(g, material));
  lights(scene);

  return {
    id: FORMS_LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer = rendererFor(m, gl);
    },
    // MapLibre 6 passes a structured render input instead of a bare matrix.
    // The projection matrix this layer needs is the default projection's main
    // matrix — the same one v4 handed over as a plain number[].
    render(_gl, args) {
      if (!renderer || !map) return;
      camera.projectionMatrix = new THREE.Matrix4()
        .fromArray(args.defaultProjectionData.mainMatrix)
        .multiply(model);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      for (const g of geometries) g.dispose();
      material.dispose();
      renderer = null;
      map = null;
    },
  };
}

// ── Shophouses ───────────────────────────────────────────────────────

export const SHOPS_LAYER_ID = "bkkx-shophouse-forms";
export type ShopsLayer = {
  layer: maplibregl.CustomLayerInterface;
  /** Old Town footprints and free-standing screened candidates toggle apart. */
  show(oldTown: boolean, candidates: boolean): void;
};

/* Doors, shutters, windows and tile courses, drawn from the bay (4 m) and
   storey (3.5 m, then 3 m) modules. vFace = distance along the wall, wall
   length, face code + 10 x style, per-building seed. Everything fades to its
   mean tone before it would shimmer. */
const FACADE_GLSL = `
  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2));
  vec3 glow = vec3(0.0);
  float code = floor(vFace.z + 0.5);
  float style = floor(code / 10.0);
  float face = code - style * 10.0;
  float z = vLocal.z;
  float px = max(fwidth(vFace.x), fwidth(z));
  float near = 1.0 - smoothstep(0.12, 0.5, px);
  if (face > 0.5 && face < 1.5) {
    float f = z / 0.24;
    diffuseColor.rgb *= 1.0 - 0.26 * smoothstep(0.55, 1.0, fract(f)) * (1.0 - smoothstep(0.3, 0.8, fwidth(f)));
  } else if (face > 1.5 && near <= 0.0) {
    // Far away, a facade is its average: a little darker than bare wall.
    if (face < 2.5 && z < 3.0) glow = vec3(0.12, 0.07, 0.025) * uNight;
    diffuseColor.rgb *= face < 2.5 ? 0.72 : 0.82;
  } else if (face > 1.5) {
    float bays = max(1.0, floor(vFace.y / BAY + 0.35));
    float b = vFace.x / vFace.y * bays;
    float bay = floor(b), bx = fract(b);
    float bw = vFace.y / bays;
    float up = floor((z - GROUND) / UPPER);
    float fy = fract((z - GROUND) / UPPER);
    float h = fract(sin(bay * 12.9898 + vFace.w * 78.233 + up * 37.719) * 43758.5453);
    vec3 wall = diffuseColor.rgb, c = wall;
    vec3 dark = vec3(0.028, 0.024, 0.02), wood = vec3(0.17, 0.088, 0.042), glass = vec3(0.05, 0.075, 0.085);
    bool shop = face < 2.5;
    // Pilaster line between bays.
    if (abs(bx - 0.5) > 0.5 - 0.11 / bw) c = wall * 0.86;
    if (z < GROUND && shop) {
      if (abs(bx - 0.5) < 0.42 && z < 2.7) {
        if (h < 0.45) {
          c = mix(dark, vec3(0.16, 0.1, 0.05), smoothstep(1.4, 2.7, z) * 0.7);
          glow = vec3(0.62, 0.36, 0.13) * (0.45 + 0.55 * smoothstep(0.2, 2.6, z));
        } else if (style < 0.5 || (style > 1.5 && style < 2.5)) {
          // Folding timber doors (บานเฟี้ยม).
          float slat = fract((bx - 0.08) * bw / 0.46);
          c = wood * (0.75 + 0.5 * h) * (slat < 0.1 ? 0.45 : 1.0);
        } else {
          c = vec3(0.26, 0.27, 0.27) * (0.72 + 0.28 * step(0.3, fract(z / 0.13)));
        }
      } else if (z > 2.8 && z < 3.42) c = wall * (h > 0.6 ? vec3(0.62, 0.5, 0.36) : vec3(0.8));
    } else if (z >= GROUND || !shop) {
      float y = z < GROUND ? z / GROUND * UPPER : fy * UPPER;
      if (style < 0.5 || (style > 1.5 && style < 2.5)) {
        // Two shuttered windows a bay, a light above each.
        float wx = abs(fract(bx * 2.0) - 0.5) * bw * 0.5;
        float ww = shop ? 0.52 : 0.4;
        if (wx < ww + 0.09 && y > 0.72 && y < 2.52) c = wall * 1.12;
        if (wx < ww && y > 0.8 && y < 2.44) {
          vec3 paint = h < 0.4 ? vec3(0.06, 0.13, 0.1) : h < 0.7 ? wood : vec3(0.1, 0.16, 0.2);
          c = y > 2.06 ? glass : paint * (wx < 0.03 ? 0.4 : 0.8 + 0.3 * step(0.45, fract(y / 0.11)));
        }
        if (z >= GROUND && fy < 0.05) c = wall * 1.16;
      } else {
        // A band of openings between slab edges.
        float half_ = shop ? 0.42 : 0.26;
        if (abs(bx - 0.5) < half_ && y > 0.95 && y < 2.35) {
          float pane = fract((bx - 0.5 + half_) * bw / 0.85);
          c = pane < 0.07 ? wall * 0.7 : glass * (0.7 + 0.9 * h);
          if (pane >= 0.07 && h > 0.72) glow = vec3(0.42, 0.29, 0.13);
        }
        if (z >= GROUND && fy < 0.07) c = wall * 0.8;
      }
    }
    diffuseColor.rgb = mix(wall * (shop ? 0.72 : 0.82), c, near);
    glow = mix(shop && z < 3.0 ? vec3(0.12, 0.07, 0.025) : vec3(0.0), glow, near) * uNight;
  }
  diffuseColor.rgb *= 0.86 + 0.14 * smoothstep(0.0, 1.5, z);`
  .replace(/BAY/g, BAY_M.toFixed(1)).replace(/GROUND/g, GROUND_M.toFixed(1)).replace(/UPPER/g, UPPER_M.toFixed(1));

function shopMesh(forms: ShopForm[], material: THREE.Material): THREE.Mesh {
  const parts = forms.map(buildShophouse);
  const n = parts.reduce((a, m) => a + m.positions.length / 3, 0);
  const position = new Float32Array(n * 3), color = new Uint8Array(n * 3), face = new Float32Array(n * 4);
  let at = 0;
  for (const m of parts) {
    position.set(m.positions, at * 3);
    for (let i = 0; i < m.colors.length; i++) color[at * 3 + i] = Math.round(m.colors[i] * 255);
    face.set(m.faces, at * 4);
    at += m.positions.length / 3;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3, true));
  geometry.setAttribute("face", new THREE.BufferAttribute(face, 4));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export function createShopsLayer(ml: typeof maplibregl, forms: ShopForm[]): ShopsLayer {
  const origin = ml.MercatorCoordinate.fromLngLat([ORIGIN.lng, ORIGIN.lat], 0);
  const s = origin.meterInMercatorCoordinateUnits();
  const model = new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z).scale(new THREE.Vector3(s, -s, s));
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  lights(scene);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 face;\nvarying vec4 vFace;\nvarying vec3 vLocal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFace = face;\nvLocal = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vFace;\nvarying vec3 vLocal;\nuniform float uNight;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FACADE_GLSL}`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;");
  };
  // Both materials patch the same Lambert program; the key keeps them apart.
  material.customProgramCacheKey = () => "bkkx-shophouse";
  const groups = [0, 1].map((g) => {
    const group = new THREE.Group();
    const tiles = tiled(forms.filter((f) => f.g === g), (f) => [f.r[0] / 10, f.r[1] / 10]);
    group.add(...tiles.map((tile) => shopMesh(tile, material)));
    return group;
  });
  scene.add(...groups);
  let map: maplibregl.Map | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  return {
    show(oldTown, candidates) {
      groups[0].visible = oldTown;
      groups[1].visible = candidates;
      map?.triggerRepaint();
    },
    layer: {
      id: SHOPS_LAYER_ID,
      type: "custom",
      renderingMode: "3d",
      onAdd(m, gl) {
        map = m;
        renderer = rendererFor(m, gl);
      },
      render(_gl, args) {
        if (!renderer) return;
        camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(model);
        renderer.resetState();
        renderer.render(scene, camera);
      },
      onRemove() {
        for (const g of groups) g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
        material.dispose();
        renderer = null;
        map = null;
      },
    },
  };
}
