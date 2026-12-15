// One indexed bark mesh, one instanced crown and one instanced mesh of cupped flowers.
// The blossom spray atlas is painted once, not loaded, and never faces the camera.
import * as T from 'three'

const TAU = Math.PI * 2
const V = (x, y, z) => new T.Vector3(x, y, z)
const radial = (angle, y, radius) => V(Math.cos(angle) * radius, y, Math.sin(angle) * radius)

function paintSprays(random) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  const petal = new Path2D(
    'M0 0 C-0.32 -0.17 -0.63 -1.03 -0.12 -1 L0 -0.86 L0.12 -1 C0.63 -1.03 0.32 -0.17 0 0'
  )
  const shades = ['#df819b', '#f7b4c0', '#ffdcdb', '#fff3e9', '#fff7f0']
  for (let cell = 0; cell < 4; cell++) {
    ctx.setTransform(1, 0, 0, 1, 256 + (cell % 2) * 512, 256 + Math.floor(cell / 2) * 512)
    // Clusters rather than a single circular cutout, with buds around the perimeter.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + random() * 0.5
      const x = Math.cos(a) * (i < 6 ? 139 : 65)
      const y = Math.sin(a) * (i < 6 ? 112 : 67)
      for (let j = 0; j < 12; j++) {
        const theta = random() * TAU,
          d = random() ** 0.5 * 72
        const radius = j < 6 ? 22 + random() * 15 : 9 + random() * 14
        ctx.save()
        ctx.translate(x + Math.cos(theta) * d, y + Math.sin(theta) * d)
        ctx.rotate(theta)
        ctx.scale(radius, radius * (0.53 + random() * 0.5))
        const shade = Math.min(3, Math.floor(j * 0.22 + random() * 1.8))
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = shades[shade + (random() > 0.5 ? 1 : 0)]
          ctx.fill(petal)
          ctx.rotate(TAU / 5)
        }
        ctx.fillStyle = '#d86a83'
        ctx.beginPath()
        ctx.arc(0, 0, 0.24, 0, TAU)
        ctx.fill()
        ctx.fillStyle = '#ffdd9c'
        ctx.fillRect(-0.1, -0.1, 0.2, 0.2)
        ctx.restore()
      }
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// A real five-petal silhouette for the outer tips, with a recessed amber throat.
function flowerGeometry() {
  const pos = [],
    rgb = [],
    idx = []
  const edge = new T.Color(0xfff3e6),
    throat = new T.Color(0xff997e)
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5,
      start = pos.length / 3
    for (const [x, y, z] of [
      [0, 0, 0],
      [0.57, -0.36, 0.12],
      [1, -0.17, 0.35],
      [0.85, 0, 0.25],
      [1, 0.17, 0.35],
      [0.57, 0.36, 0.12],
    ]) {
      pos.push(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z)
      rgb.push(...(x ? edge : throat).toArray())
    }
    for (let j = 1; j < 5; j++) idx.push(start, start + j, start + j + 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(idx)
  return geo
}

// Apply the identical displacement to the colour and shadow passes. The wind
// travels in world space; local scale/rotation must not change its direction.
function sway(material, clock, gust, atlas) {
  material.customProgramCacheKey = () => (atlas ? 'sakura-spray' : 'sakura-flower')
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uGroveTime: clock, uGroveGust: gust })
    shader.vertexShader = `uniform float uGroveTime, uGroveGust;
      ${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `
      vec4 branch = instanceMatrix * vec4(transformed, 1.0);
      float phase = dot(instanceMatrix[3].xz, vec2(.67, .43));
      float lean = (.036 + .067 * uGroveGust) * sin(uGroveTime * 1.31 + phase)
                 + .13 * uGroveGust + .012 * sin(3.2 * uGroveTime + branch.z * 2.);
      branch.xyz += vec3(lean, .33 * lean, .37 * lean);
      vec4 mvPosition = modelViewMatrix * branch;
      gl_Position = projectionMatrix * mvPosition;
    `
    )
    if (atlas) {
      // Edge-on sprays otherwise collapse into streaks at the last mip levels.
      shader.vertexShader = 'varying float groveFacing;\n' + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        vec3 blossomNormal = normalize(mat3(modelViewMatrix) * instanceMatrix[2].xyz);
        vec3 toEye = isOrthographic ? vec3(0., 0., 1.) : normalize((modelViewMatrix * instanceMatrix[3]).xyz);
        groveFacing = smoothstep(.16, .48, abs(dot(blossomNormal, toEye)));
        #include <uv_vertex>
        vec2 quadrant = vec2(float(gl_InstanceID % 2), float((gl_InstanceID / 2) % 2));
        vMapUv = .5 * (quadrant + vMapUv);
      `
      )
      shader.fragmentShader =
        'varying float groveFacing;\n' +
        shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `
          diffuseColor.a *= groveFacing;
          #include <alphatest_fragment>
        `
        )
    }
  }
  return material
}

export function addGrove(scene, treeList) {
  if (!treeList.length) return () => {}
  let state = 371
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const positions = [],
    colors = [],
    indices = []
  const bark = new T.Color(0x593642),
    shadow = new T.Color(0x271c2b)
  const matrix = new T.Object3D()
  const clock = { value: 0 },
    gust = { value: 0 }
  const sprays = paintSprays(random)
  const crown = new T.InstancedMesh(
    new T.PlaneGeometry(),
    sway(
      new T.MeshBasicMaterial({
        map: sprays,
        alphaTest: 0.36,
        side: T.DoubleSide,
      }),
      clock,
      gust,
      true
    ),
    treeList.length * 9 * 4 * 5
  )
  crown.customDepthMaterial = sway(
    new T.MeshDepthMaterial({
      map: sprays,
      alphaTest: 0.49,
      side: T.DoubleSide,
      depthPacking: T.RGBADepthPacking,
    }),
    clock,
    gust,
    true
  )
  const tips = new T.InstancedMesh(
    flowerGeometry(),
    sway(
      new T.MeshBasicMaterial({
        side: T.DoubleSide,
        vertexColors: true,
      }),
      clock,
      gust,
      false
    ),
    treeList.length * 9 * 4 * 2
  )
  let spray = 0,
    flower = 0

  for (const [x, y, z, scale = 1] of treeList) {
    const origin = V(x, y, z)
    const angle = random() * TAU
    const hue = new T.Color(0xf27c9c).lerp(new T.Color(0xf8a7ba), random())
    const light = new T.Color(0xfff2e5)
    const lean = 0.17 + 0.35 * random()
    const spine = new T.CatmullRomCurve3([
      V(0, -0.14, 0),
      radial(angle, 0.45, 0.04),
      radial(angle, 1.45, lean),
      radial(angle + 0.6, 2.45, lean * 0.83),
      radial(angle + 1.7, 3.45, lean * 0.43),
      radial(angle + 1.9, 4.6, 0.32),
    ])
    function limb(curve, radius, end, steps, sides) {
      const frames = curve.computeFrenetFrames(steps, false)
      const offset = positions.length / 3
      for (let i = 0; i <= steps; i++) {
        const f = i / steps,
          axis = curve.getPointAt(f)
        const r = end + (radius - end) * (1 - f) ** (curve === spine ? 1.18 : 0.78)
        for (let j = 0; j < sides; j++) {
          const a = (TAU * j) / sides + 0.32 * f
          const groove = 0.5 + 0.5 * Math.cos(5 * a + f * 0.4)
          const w = r * (0.88 + 0.17 * groove + 0.06 * random()) * (curve === spine && i === 0 ? 1.65 : 1)
          const point = axis
            .clone()
            .addScaledVector(frames.normals[i], Math.cos(a) * w)
            .addScaledVector(frames.binormals[i], Math.sin(a) * w)
            .multiplyScalar(scale)
            .add(origin)
          positions.push(point.x, point.y, point.z)
          colors.push(
            ...shadow
              .clone()
              .lerp(bark, 0.24 + 0.57 * groove + 0.18 * random())
              .toArray()
          )
          if (i === steps) continue
          const p = offset + i * sides + j,
            q = offset + i * sides + ((j + 1) % sides)
          indices.push(p, q, p + sides, q, q + sides, p + sides)
        }
      }
    }
    limb(spine, 0.255, 0.034, 14, 12)
    for (let i = 0; i < 5; i++) {
      const a = angle + (i * TAU) / 5
      limb(
        new T.CatmullRomCurve3([
          spine.getPointAt(0.12),
          radial(a, 0.11, 0.34),
          radial(a + 0.18, -0.07, 0.64 + random() * 0.26),
        ]),
        0.115,
        0.01,
        4,
        5
      )
    }
    function cluster(center, direction) {
      const tint = hue.clone().lerp(light, T.MathUtils.clamp((center.y - 3) * 0.4 + 0.24 * random(), 0, 1))
      const target = center.clone().multiplyScalar(scale).add(origin)
      for (let j = 0; j < 5; j++) {
        const a = direction + j * 2.4,
          size = (j === 0 ? 1.66 : 0.94 + random() * 0.63) * scale
        matrix.position.copy(target).addScaledVector(radial(a, random() * 0.46 - 0.2, j ? 0.32 : 0), scale)
        matrix.rotation.set(j === 0 ? -1.31 : random() * 1.72 - 0.86, a, random() * 1.25 - 0.62, 'YXZ')
        matrix.scale.set(size, size * 0.88, 1)
        matrix.updateMatrix()
        crown.setMatrixAt(spray, matrix.matrix)
        crown.setColorAt(spray++, tint.clone().multiplyScalar(0.85 + random() * 0.35))
      }
      for (let j = 0; j < 2; j++) {
        const a = direction + 2.4 * j
        matrix.position.copy(target).addScaledVector(radial(a, random() * 0.49 - 0.29, 0.55), scale)
        matrix.rotation.set((random() - 0.5) * Math.PI, a, random() * TAU, 'YXZ')
        matrix.scale.setScalar(scale * (0.044 + random() * 0.036))
        matrix.updateMatrix()
        tips.setMatrixAt(flower, matrix.matrix)
        tips.setColorAt(flower++, tint.clone().lerp(light, 0.65).multiplyScalar(1.28))
      }
    }
    // The last whorl grows upright; the lower boughs reach farther out over the water.
    for (let k = 0; k < 9; k++) {
      const a = angle + 2.4 * k + random() * 0.43
      const base = spine.getPointAt(0.34 + 0.065 * k)
      const reach = 1.93 - 0.17 * k + random() * 0.34
      const tip = radial(a, 3.17 + 0.175 * k + random() * 0.16, reach)
      const main = new T.CatmullRomCurve3([
        base,
        base
          .clone()
          .lerp(tip, 0.34)
          .add(radial(a + 0.74, -0.12, 0.19)),
        tip.clone().add(radial(a + 2.37, -0.53, 0.29)),
        tip,
      ])
      limb(main, 0.108 - 0.006 * k, 0.016, 7, 6)
      cluster(tip, a)
      for (let j = 0; j < 3; j++) {
        const root = main.getPointAt(0.39 + j * 0.19)
        const side = a + (j % 2 ? 1 : -1) * (0.87 + random() * 0.7)
        const end = root.clone().add(radial(side, 0.42 + random() * 0.47, 0.51 + random() * 0.38))
        end.y = Math.min(end.y, 4.61 + random() * 0.15)
        const elbow = root
          .clone()
          .lerp(end, 0.63)
          .add(radial(side - 1, -0.14, 0.09))
        limb(new T.CatmullRomCurve3([root, elbow, end]), 0.039, 0.006, 4, 4)
        cluster(end, side)
      }
    }
  }
  const wood = new T.BufferGeometry()
  wood.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  wood.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  wood.setIndex(indices)
  wood.computeVertexNormals()
  const trunks = new T.Mesh(wood, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
  trunks.castShadow = trunks.receiveShadow = crown.castShadow = true
  scene.add(trunks, crown, tips)
  return (seconds, windBurst = 0) => {
    clock.value = seconds
    gust.value = windBurst
  }
}
