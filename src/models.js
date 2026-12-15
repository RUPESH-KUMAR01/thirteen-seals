// GLB loading shared by every system. Models arrive after the first frame; stand-ins draw until then.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader(), cache = new Map();
export const loadGLB = name => {
  if (!cache.has(name)) cache.set(name, new Promise((res, rej) => loader.load(`./models/${name}.glb`, res, undefined, rej)));
  return cache.get(name);
};

// One static mesh -> a geometry baked to stand on y=0, centred on x/z, scaled so `axis` measures `size` metres.
export function bakeStatic(gltf, size, axis = 'y') {
  let src = null; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
  geo.computeBoundingBox();
  const b = geo.boundingBox, sz = b.getSize(new THREE.Vector3()), k = size / sz[axis];
  geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(k, k, k);
  for (const n of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) geo.deleteAttribute(n);
  if (!geo.attributes.normal) geo.computeVertexNormals(); // colour-baked props ship without normals
  geo.computeBoundingSphere();
  return { geometry: geo, map: src.material.map, vertexColors: !!geo.attributes.color };
}

// Fit a whole (possibly skinned) scene: returns the scale and y offset that make it `height` tall, feet on y=0.
export function fit(object, height) {
  const b = new THREE.Box3().setFromObject(object), k = height / (b.max.y - b.min.y);
  return { k, y: -b.min.y * k };
}
