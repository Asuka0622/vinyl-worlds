import * as T from 'three'

const TAU = Math.PI * 2
const SUN = new T.Vector3(-0.32, 0.29, -0.91).normalize()

// A camera-centred sky, with a distant sun and streaks of thin cirrus. Write the
// far depth so opaque roofs, hills and trees reject the expensive sky pixels.
function sky(uniforms) {
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main(){
        vRay = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vRay;
      uniform vec3 uSun;
      uniform float uTime;
      float hash(vec2 p){
        vec3 p3 = fract(p.xyx * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3. - 2.*f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                   mix(hash(i+vec2(0.,1.)), hash(i+1.), f.x), f.y);
      }
      void main(){
        vec3 d = normalize(vRay);
        float h = max(0., d.y);
        float s = max(0., dot(d,uSun));
        vec3 c = mix(vec3(.93,.47,.39), vec3(.54,.245,.42), smoothstep(.015,.39,h));
        c = mix(c, vec3(.099,.087,.26), smoothstep(.25,.83,h));
        c += vec3(.58,.255,.079) * pow(s, 9.);
        // Thin clouds lie on a virtual level plane, continuous across azimuth.
        vec2 p = d.xz / (.09+h) * vec2(1.15,3.9) + vec2(.0045*uTime,0.);
        float n = .66*noise(p) + .24*noise(2.12*p) + .1*noise(5.4*p);
        float veil = smoothstep(.52,.83,n) * smoothstep(.035,.23,h);
        c = mix(c, vec3(.99,.52,.53) + vec3(.32,.24,.12)*s, .29*veil);
        float a = length(d - uSun);
        c += vec3(1.,.55,.28) * (.48*exp(-24.*a) + .19*exp(-8.*a));
        c = mix(c, vec3(2.55,1.89,1.05), 1.-smoothstep(.031,.033,a));
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1, 32, 18), material)
  mesh.name = 'Twilight • peach to indigo'
  mesh.frustumCulled = false
  mesh.renderOrder = 90
  return mesh
}

// Periodic ridge profiles in world space: winding banks near the water, then
// taller and paler silhouettes. All five layers share a single indexed mesh.
function hills(uniforms) {
  const positions = [],
    colors = [],
    indices = []
  const layers = [
    // radius, height, relief, ridge tint
    [32, 1.35, 0.93, 0x574363],
    [44, 5.8, 3.5, 0x674773],
    [63, 10.7, 6.5, 0x755681],
    [88, 17.6, 10, 0x956d92],
    [121, 27, 17, 0xb789a0],
  ]
  const segments = 576
  for (const [i, [radius, height, relief, tint]] of layers.entries()) {
    const base = positions.length / 3
    const phase = i * 3.2 + 0.68
    const c = new T.Color(tint)
    for (let k = 0; k < segments; k++) {
      const a = (TAU * k) / segments
      const dx = Math.sin(a),
        dz = -Math.cos(a)
      const r = radius * (1 + 0.061 * Math.cos(5 * a + phase) + 0.026 * Math.sin(13 * a))
      const rise =
        0.51 * Math.sin(4 * a + phase) +
        0.35 * Math.sin(7 * a - 2 * phase) +
        0.22 * Math.cos(11 * a + phase) +
        0.103 * Math.cos(25 * a - phase) +
        0.056 * Math.sin(55 * a + phase) +
        0.026 * Math.cos(121 * a)
      // A dip in the valley keeps the sunset visible from the bridge.
      const gap = 1 - 0.39 * Math.pow(Math.max(0, dx * SUN.x + dz * SUN.z) / Math.hypot(SUN.x, SUN.z), 15)
      const crest = Math.max(0.3, (height + rise * relief) * gap)
      const j = base + k * 2,
        next = base + ((k + 1) % segments) * 2
      positions.push(dx * (r - 1), -3, dz * (r - 1), dx * r, crest, dz * r)
      colors.push(c.r * 0.59, c.g * 0.65, c.b * 0.73, c.r, c.g, c.b)
      indices.push(j, j + 1, next, next, j + 1, next + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  const m = new T.ShaderMaterial({
    uniforms,
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vInk;
      varying vec3 vWorld;
      void main(){
        vInk = color;
        vWorld = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vInk;
      varying vec3 vWorld;
      uniform vec3 uSun;
      uniform vec3 uHaze;
      void main(){
        vec3 ray = vWorld - cameraPosition;
        float distanceToEye = length(ray);
        float scatter = pow(max(0.,dot(normalize(ray),uSun)), 8.);
        float footing = exp(-max(0.,vWorld.y) / (.075*distanceToEye + 2.2));
        float mist = clamp(.16 + .34*smoothstep(18.,115.,distanceToEye) + .38*footing, 0., .92);
        vec3 light = uHaze + vec3(.30,.12,.047)*scatter;
        gl_FragColor = vec4(mix(vInk, light, mist), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(g, m)
  mesh.name = 'Valley • five receding ridges'
  return mesh
}

// Fixed, far-to-near world bands preserve parallax and avoid per-frame CPU sorting.
// Each splat has its own elliptical footprint, opacity, tilt and wind phase.
// An instanced quad keeps large wisps independent of hardware point-size limits.
function sakuraBanks(uniforms) {
  let seed = 11472
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const centers = [],
    ellipses = [],
    tints = []
  const add = (x, y, z, rx, ry, angle, tint, alpha) => {
    centers.push(x, y, z)
    ellipses.push(rx, ry, angle, rand() * TAU)
    tints.push(tint.r, tint.g, tint.b, alpha)
  }
  const shade = new T.Color(0x844c73),
    blush = new T.Color(0xee8caa)
  const ivory = new T.Color(0xffdfd8),
    cloud = new T.Color(0xf3bfcb)
  // In each group a dark underside carries a loosely lit top and small floret
  // clusters. Staggered heights and non-concentric shorelines break up the ring.
  for (const [radius, count, y0, scale] of [
    [58, 136, 8.0, 1.45],
    [40, 118, 4.5, 1.2],
    [28, 99, 2.2, 1],
  ]) {
    for (let k = 0; k < count; k++) {
      const a = (TAU * (k + rand() * 0.85)) / count
      const r = radius + 1.7 * Math.sin(5 * a + radius) + rand() * 2 - 1
      const x = r * Math.sin(a),
        z = -r * Math.cos(a)
      const h = y0 + scale * (0.95 * Math.sin(7 * a) + 0.66 * Math.cos(9 * a + radius) + rand() * 1.75)
      const w = scale * (1.38 + rand() * 1.38)
      add(x, h - 0.5 * w, z, 1.92 * w, 1.45 * w, rand() * 0.44 - 0.22, shade, 0.91)
      for (let j = 0; j < 8; j++) {
        const b = j * 2.4,
          f = Math.sqrt(j / 8)
        const u = x + Math.cos(b) * f * w,
          v = z + Math.sin(b) * f * w
        const y = h + w * (0.42 - 0.81 * f * f + rand() * 0.5)
        const size = w * (0.53 + rand() * 0.52)
        const tint = blush
          .clone()
          .lerp(shade, f * f * 0.58)
          .lerp(ivory, rand() * 0.27)
        add(u, y, v, size * 1.35, size * 0.89, rand() * 0.95 - 0.475, tint, 0.84)
        const light = blush.clone().lerp(ivory, 0.18 + rand() * 0.8)
        add(u - 0.14 * size, y + 0.33 * size, v, size * 0.64, size * 0.39, rand() * 0.72 - 0.36, light, 0.67)
        if (j % 2 === 0) add(u + 0.4 * size, y + 0.51 * size, v, size * 0.4, size * 0.22, -0.39, ivory, 0.58)
      }
    }
    // Feathered mist fingers weave through the darker bases of the crowns.
    for (let j = 0; j < 33; j++) {
      const a = j * 2.4
      add(
        (radius - 2) * Math.sin(a),
        y0 * 0.54 + rand() * 1.7,
        (radius - 2) * Math.cos(a),
        3.6 + 5 * rand(),
        0.4 + rand() * 0.85,
        rand() * 0.21 - 0.105,
        cloud,
        0.16 + rand() * 0.16
      )
    }
  }
  const g = new T.InstancedBufferGeometry()
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setAttribute('centerWS', new T.InstancedBufferAttribute(new Float32Array(centers), 3))
  g.setAttribute('ellipse', new T.InstancedBufferAttribute(new Float32Array(ellipses), 4))
  g.setAttribute('tint', new T.InstancedBufferAttribute(new Float32Array(tints), 4))
  g.instanceCount = centers.length / 3
  const m = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 centerWS;
      attribute vec4 ellipse;
      attribute vec4 tint;
      uniform float uTime, uBurst;
      uniform vec3 uHaze;
      varying vec2 vDisc;
      varying vec4 vTint;
      void main(){
        vec3 center = centerWS;
        float sway = sin(uTime*.64 + center.x*.33 + center.z*.19 + ellipse.w*.2);
        center.x += (.049+.19*uBurst)*sway + .26*uBurst;
        center.y += .035*sin(ellipse.w+uTime*.84);
        vec4 view = modelViewMatrix * vec4(center,1.);
        float c = cos(ellipse.z), s = sin(ellipse.z);
        view.xy += mat2(c,s,-s,c) * (position.xy * ellipse.xy);
        gl_Position = projectionMatrix * view;
        vDisc = position.xy;
        float dist = length(center-cameraPosition);
        float haze = .12 + smoothstep(15.,72.,dist)*.43
                   + .24*exp(-max(0.,center.y)*.63);
        vTint = vec4(mix(tint.rgb,uHaze,haze),tint.a * smoothstep(3.,11.,dist));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vDisc;
      varying vec4 vTint;
      void main(){
        float r2 = dot(vDisc,vDisc);
        float weight = max(0., exp(-3.95*r2) - .01926);
        gl_FragColor = vec4(vTint.rgb, weight*vTint.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const bank = new T.Mesh(g, m)
  bank.name = 'Far sakura • Gaussian clusters and low mist'
  bank.frustumCulled = false
  // Render before transparent petals, lamps and other foreground glints.
  bank.renderOrder = -20
  return bank
}

export function addAtmosphere(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uBurst: { value: 0 },
    uSun: { value: SUN },
    uHaze: { value: new T.Color(0xe5adae) },
  }
  scene.add(sky(uniforms), hills(uniforms), sakuraBanks(uniforms))
  return (tSeconds, windBurst = 0) => {
    uniforms.uTime.value = tSeconds
    uniforms.uBurst.value = windBurst
  }
}
