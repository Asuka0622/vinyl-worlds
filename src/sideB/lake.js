import * as T from 'three'

// A periodic height field, packed once. Two drifting projections of this map
// supply continuous normal slopes, soft shoreline reflections and glints.
function waveTexture() {
  const n = 256,
    data = new Uint8Array(n * n * 4)
  const waves = [
    [2, 1, 0.1],
    [-1, 4, 0.3],
    [5, 3, 0.8],
    [-4, 9, 0.4],
    [7, 13, 0.9],
    [-2, 17, 0.6],
    [15, 22, 0.7],
    [6, -37, 0.2],
  ]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let sx = 0,
        sz = 0,
        broad = 0,
        detail = 0
      for (let i = 0; i < waves.length; i++) {
        const [u, v, p] = waves[i]
        const phase = 2 * Math.PI * ((x * u + y * v) / n + p)
        const slope = Math.cos(phase) / (Math.abs(u) + Math.abs(v))
        sx += u * slope
        sz += v * slope
        if (i < 4) broad += Math.sin(phase)
        else detail += Math.sin(phase)
      }
      const j = (y * n + x) * 4
      data[j] = 128 + 37 * sx
      data[j + 1] = Math.min(255, Math.max(0, 128 + 22 * sz))
      data[j + 2] = 128 + 31 * broad
      data[j + 3] = 128 + 31 * detail
    }
  }
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

const waterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
  }
`

const waterFragment = /* glsl */ `
  uniform sampler2D uWaves;
  uniform float uTime, uFinale, uBoat;
  uniform vec3 uMist;
  varying vec3 vWorld;

  // Locate a virtual image *below* the water, then break up the reflection
  // with the same slope field used for the sky. No mirror camera or extra pass.
  float gleam(vec2 offset, vec2 eyeDir, float trail) {
    float along = dot(offset, eyeDir);
    float across = dot(offset, vec2(-eyeDir.y,eyeDir.x));
    return exp2(-22.*across*across - along*along*trail);
  }
  float lampGlow(vec2 q, vec2 dir, float offset, float n) {
    vec2 lamp = sign(q.y)*vec2(.35+.48*sin(1.74*n+uTime*.35), offset+n*.95);
    vec2 delta = q-lamp;
    float lit = smoothstep(.0,.18,uFinale*1.18-n/7.);
    float fade = 1.-smoothstep(.44,.95,abs(delta.y));
    return lit * fade * (gleam(delta,dir,4.) + .25*exp2(-2.5*dot(delta,delta)));
  }
  void main() {
    vec2 p = vWorld.xz;
    vec3 toEye = cameraPosition - vWorld;
    float d = length(toEye);
    vec3 eye = toEye/d;
    vec2 dir = toEye.xz/max(length(toEye.xz),.001);
    vec4 a = texture2D(uWaves, p * vec2(.071,.102) + uTime * vec2(.009,.014));
    vec4 b = texture2D(uWaves, mat2(.13,.069,-.056,.178)*p - uTime*vec2(.012,.019));
    vec2 slope = a.rg + b.rg - 1.;
    vec3 N = normalize(vec3(slope.x*.16, 1., slope.y*.135));
    vec3 R = reflect(-eye,N);
    float fresnel = pow(1.-clamp(dot(N,eye),0.,1.), 3.);
    float sheen = smoothstep(.43,.78,.52*a.a + .48*b.a);

    // Silhouettes get taller near the reflected banks and open to the sky
    // in the middle of the valley. Shift in view space as the camera turns.
    vec2 bankUV = (p + 12.*R.xz + slope*.96)*.031;
    vec4 bank = texture2D(uWaves,bankUV);
    float crest = .22 + .27*bank.b + .09*bank.a;
    float tree = 1.-smoothstep(crest-.055,crest+.09,R.y);
    float sun = max(dot(R,normalize(vec3(-.32,.29,-.91))),0.);
    vec3 sky = mix(vec3(.93,.47,.39),vec3(.54,.245,.42),smoothstep(.015,.39,R.y));
    sky = mix(sky, vec3(.099,.087,.26), smoothstep(.25,.83,R.y));
    vec3 blossom = mix(vec3(.127,.082,.225),vec3(.61,.216,.308),
                       smoothstep(.25,.81,bank.b + .2*slope.x));
    vec3 reflection = mix(sky,blossom,.78*tree);
    vec3 rgb = mix(vec3(.032,.16,.205),reflection,.32+.56*fresnel);
    rgb += vec3(1.,.52,.20)*(pow(sun,21.)*.44 + pow(sun,255.)*(.32+1.55*sheen));
    rgb += vec3(.26,.16,.19)*sheen*(.09+.26*fresnel);

    vec2 project = toEye.xz/max(cameraPosition.y,.3);
    vec2 ripple = slope * vec2(.82,.64);
    vec2 q = p - project*.22 + ripple;
    // Interpolate neighbours instead of cutting the reflections at cell edges.
    // Only a narrow strip around the river needs these lamp calculations.
    float lights = 0.;
    if (uFinale > .0 && abs(q.x)<3. && abs(q.y)<10.) {
      float offset = 1.6+.5*sin(uTime*.25);
      float n = clamp(floor((abs(q.y)-offset)/.95),0.,6.);
      lights = lampGlow(q,dir,offset,n) + lampGlow(q,dir,offset,n+1.);
    }
    vec2 boat = p-project*1.2+ripple-vec2(15.,3.35);
    lights += uBoat * 1.4*gleam(boat,dir,1.8);
    vec2 bridge = p-project*4.85+ripple*1.78;
    bridge.x = abs(bridge.x)-1.25;
    bridge.y -= 3.*clamp(floor(bridge.y/3.+.5),-2.,3.);
    lights += .55*gleam(bridge,dir,1.)*(1.-smoothstep(1.,1.5,abs(bridge.y)));
    rgb += vec3(1.9,.69,.122)*lights*(.39+.98*sheen);
    float haze = 1.-exp(-.000729*d*d);
    rgb = mix(rgb,uMist,haze);
    // Retain the koi and river bed when looking down; opaque near horizon.
    float alpha = mix(.44+.45*fresnel+.11*sheen,1.,smoothstep(6.,20.,d));
    gl_FragColor = vec4(rgb, min(1.,alpha+lights*.3));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Fish face +X. The body is swept along a tapered spine. The fins use their
// own rims and rays and flex farther than the spine under the same tail wave.
function koiGeometry() {
  const p = [],
    triangles = [],
    part = []
  function vertex(x, y, z, type = 0) {
    p.push(x, y, z)
    part.push(type)
    return part.length - 1
  }
  const rings = 28,
    sides = 16
  for (let i = 0; i <= rings; i++) {
    const u = i / rings
    const radius = Math.max(0.004, 0.098 * Math.sqrt(Math.sin(Math.PI * u)) * (1.29 - 0.83 * u))
    for (let j = 0; j < sides; j++) {
      const a = (j * 2 * Math.PI) / sides
      const id = vertex(0.31 - 0.56 * u, radius * Math.cos(a), 0.89 * radius * Math.sin(a))
      if (i === 0) continue
      const k = id + (j === sides - 1 ? 1 - sides : 1)
      triangles.push(id - sides, id, k, k, k - sides, id - sides)
    }
  }
  function fan(origin, rim, kind) {
    const center = vertex(...origin, kind)
    let prev
    for (const point of rim) {
      const next = vertex(...point, kind)
      if (prev !== undefined) triangles.push(center, prev, next)
      prev = next
    }
  }
  for (const s of [-1, 1]) {
    fan(
      [0.116, -0.012, s * 0.06],
      [
        [0.14, -0.019, s * 0.072],
        [0.09, -0.024, s * 0.144],
        [0.038, -0.031, s * 0.162],
        [-0.023, -0.028, s * 0.159],
        [-0.054, -0.017, s * 0.13],
        [0.008, -0.023, s * 0.076],
      ],
      1
    )
    fan(
      [-0.21, 0, 0],
      [
        [-0.236, s * 0.012, 0],
        [-0.26, s * 0.039, 0.01],
        [-0.345, s * 0.079, 0.03],
        [-0.407, s * 0.098, 0.047],
        [-0.372, s * 0.043, 0.026],
        [-0.345, 0, 0],
        [-0.27, 0, 0],
      ],
      1
    )
    // Bead eyes slightly embedded in the head.
    const eye = new T.SphereGeometry(0.011, 8, 5).translate(0.239, 0.033, s * 0.057)
    const verts = eye.getAttribute('position'),
      start = part.length
    for (let j = 0; j < verts.count; j++) vertex(verts.getX(j), verts.getY(j), verts.getZ(j), 2)
    for (const index of eye.index.array) triangles.push(start + index)
    eye.dispose()
  }
  fan(
    [0.01, 0.07, 0],
    [
      [0.08, 0.082, 0],
      [0.021, 0.126, 0.012],
      [-0.076, 0.11, 0.008],
      [-0.152, 0.081, 0.005],
      [-0.19, 0.03, 0],
    ],
    1
  )
  const geometry = new T.BufferGeometry()
  geometry.setIndex(triangles)
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setAttribute('part', new T.Float32BufferAttribute(part, 1))
  geometry.computeVertexNormals()
  return geometry
}

const koiVertex = /* glsl */ `
  uniform float uTime;
  attribute float part;
  attribute vec2 fish;
  varying vec3 vBody;
  varying float vPart, vPattern, vLight;
  void main() {
    vec3 pos = position;
    float weight = smoothstep(.0,.68,.29-position.x);
    float phase = uTime*5.9 + fish.x + pos.x*7.;
    pos.z += sin(phase)*weight*weight*.091;
    pos.y += .013*sin(phase)*smoothstep(.083,.16,abs(pos.z));
    vLight = .42+.58*max(0.,normal.y)+.13*sin(phase+pos.x*45.+pos.z*18.);
    vBody = position;
    vPart = part;
    vPattern = fish.y;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos,1.);
  }
`
const koiFragment = /* glsl */ `
  varying vec3 vBody;
  varying float vPart, vPattern, vLight;
  void main() {
    vec3 p = vBody;
    float pigment = sin(p.x*(16.+vPattern*3.)+vPattern+sin(p.z*28.)) +
                    .78*cos(p.z*44.+p.x*8.+vPattern)+.25*sin(64.*p.x+21.*p.z);
    vec3 ivory = vec3(1.3,1.07,.84);
    vec3 red = vPattern>4.5 ? vec3(1.98,.67,.038) : vec3(1.64,.039,.008);
    vec3 rgb = mix(ivory,red,smoothstep(.01,.13,pigment));
    if(vPattern>2. && vPattern<4.5) rgb *= 1.-.92*smoothstep(1.1,1.35,-pigment);
    if(vPart>.5) rgb = mix(ivory,red,.20+.16*cos(atan(p.z,p.x)*81.));
    if(vPart>1.5) rgb = vec3(.027,.031,.04);
    gl_FragColor = vec4(rgb*vLight,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function addLake(scene) {
  const time = { value: 0 }
  const water = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShaderMaterial({
      uniforms: {
        uTime: time,
        uWaves: { value: waveTexture() },
        uFinale: { value: 0 },
        uBoat: { value: 0 },
        uMist: { value: scene.fog?.color || new T.Color(0xe5adae) },
      },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
      transparent: true,
      depthWrite: false,
    })
  )
  water.rotation.x = -Math.PI / 2
  water.renderOrder = -1
  const bed = new T.Mesh(water.geometry, new T.MeshBasicMaterial({ color: 0x174657 }))
  bed.rotation.x = water.rotation.x
  bed.position.y = -1.15
  scene.add(bed, water)

  const trails = []
  // School centres and elliptical radii leave the bridge supports clear.
  for (const [x, z, rx, rz, count] of [
    [15, 4.1, 2.1, 1.32, 6],
    [0, -2, 0.56, 0.82, 3],
    [-3, 3.5, 1.83, 1.1, 4],
    [6, -3, 2.23, 1.16, 4],
  ]) {
    for (let i = 0; i < count; i++) {
      const n = trails.length
      // Match angular speeds within a school so fish cannot overtake and
      // clip through one another. Offset each ellipse for a looser formation.
      trails.push({
        x,
        z,
        rx: rx * (1 + 0.16 * Math.sin(n * 19)),
        rz: rz * (1 + 0.15 * Math.cos(n * 13)),
        phase: (i * 2 * Math.PI) / count + 0.13 * Math.sin(n * 23),
        speed: 0.36 + 0.08 * Math.sin(x * 37),
        size: 0.72 + 0.41 * ((n * 0.618) % 1),
        depth: 0.185 + 0.16 * ((n * 0.319) % 1),
      })
    }
  }
  const geometry = koiGeometry()
  geometry.setAttribute(
    'fish',
    new T.InstancedBufferAttribute(
      new Float32Array(trails.flatMap((_, i) => [i * 2.37, (i * 3.81) % (2 * Math.PI)])),
      2
    )
  )
  const koi = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: koiVertex,
      fragmentShader: koiFragment,
      side: T.DoubleSide,
    }),
    trails.length
  )
  koi.instanceMatrix.setUsage(T.DynamicDrawUsage)
  koi.boundingSphere = new T.Sphere(new T.Vector3(6, 0, 1), 14)
  scene.add(koi)
  const pose = new T.Object3D()
  return function update(t, finale = 0, boatLit = 0) {
    time.value = t
    water.material.uniforms.uFinale.value = finale
    water.material.uniforms.uBoat.value = boatLit
    for (let i = 0; i < trails.length; i++) {
      const { x, z, rx, rz, phase, speed, size, depth } = trails[i]
      const a = t * speed + phase
      pose.position.set(x + rx * Math.cos(a), -depth + 0.038 * Math.sin(t * 1.2 + i), z + rz * Math.sin(a))
      pose.rotation.y = Math.atan2(-rz * Math.cos(a), -rx * Math.sin(a))
      pose.scale.setScalar(size)
      pose.updateMatrix()
      koi.setMatrixAt(i, pose.matrix)
    }
    koi.instanceMatrix.needsUpdate = true
  }
}
