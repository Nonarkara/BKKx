// MapLibre custom layer that draws the Old Town's Thai forms with three.js.
// Loaded only when the atlas zooms into Rattanakosin with Old Town 3D on
// (AtlasView imports this module lazily), so three.js never reaches a
// visitor who stays at city scale.
//
// One merged mesh, one material, vertex colours, Lambert light. The specs
// come from /data/bkk-heritage-forms.json; the shapes from
// heritage-geometry.ts. No textures: tile courses on roofs and the relief on
// glazed prangs are drawn in the shader, and fade before they would shimmer.
import * as THREE from "three";
import type * as maplibregl from "maplibre-gl";
import { buildForm, ORIGIN, type FormSpec, type Mesh } from "./heritage-geometry.ts";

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

  // Build once. ~0.5M triangles for the island, one draw call.
  const meshes = await buildInSlices(forms);
  const vertices = meshes.reduce((n, m) => n + m.mats.length, 0);
  const positions = new Float32Array(vertices * 3);
  const colors = new Uint8Array(vertices * 3);
  const mats = new Uint8Array(vertices);
  let at = 0;
  for (const m of meshes) {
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
  // Faces are wound both ways and the Mercator flip mirrors them; draw both sides.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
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
  scene.add(new THREE.Mesh(geometry, material));
  // Late-afternoon light from the south-west — the Chao Phraya side.
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.1);
  sun.position.set(-0.6, -0.8, 1.2).normalize();
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x6b5f4a, 1.7));

  return {
    id: FORMS_LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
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
      geometry.dispose();
      material.dispose();
      renderer = null;
      map = null;
    },
  };
}
