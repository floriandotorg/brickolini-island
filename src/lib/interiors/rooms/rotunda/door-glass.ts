import * as THREE from 'three'

const PANE = 'revolving glass'

export const doorGlassAt = (portal: THREE.Object3D): THREE.ShaderMaterial | null => {
  const pane = portal.parent?.getObjectByName(PANE)
  return pane instanceof THREE.Mesh && pane.material instanceof THREE.ShaderMaterial ? pane.material : null
}

let preview: THREE.Texture | null = null

export const doorTexture = (): THREE.Texture => {
  if (preview == null) {
    preview = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load('/interiors/door-view.webp')
    preview.colorSpace = THREE.SRGBColorSpace
  }
  return preview
}

export const doorUniforms = () => ({
  preview: { value: doorTexture() },
  island: { value: null },
  blend: { value: 0 },
  outward: { value: new THREE.Vector3(0, 0, 1) },
})

export const doorProjection = `
  uniform sampler2D preview;
  uniform sampler2D island;
  uniform float blend;
  uniform vec3 outward;
  vec2 projectView(vec3 ray) {
    vec3 right = cross(outward, vec3(0., 1., 0.));
    return 0.5 + vec2(0.305556, 0.55) * vec2(dot(ray, right), ray.y) / max(0.32, dot(ray, outward));
  }
`

export const revolvingGlass = (width: number, height: number): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    name: PANE,
    uniforms: { ...doorUniforms(), halfSize: { value: new THREE.Vector2(width / 2, height / 2) }, hall: { value: null }, toHall: { value: new THREE.Matrix3() } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 pane;
      varying vec3 ray;
      varying vec3 facing;
      varying vec3 across;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        ray = world.xyz - cameraPosition;
        pane = position.zy;
        facing = normalize(mat3(modelMatrix) * normal);
        across = normalize(modelMatrix[2].xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      ${doorProjection}
      uniform samplerCube hall;
      uniform vec2 halfSize;
      uniform mat3 toHall;
      uniform mat4 projectionMatrix;
      varying vec2 pane;
      varying vec3 ray;
      varying vec3 facing;
      varying vec3 across;

      vec3 transmitted(vec3 direction, vec2 dispersion, float blur) {
        vec2 uv = projectView(direction);
        vec3 light = vec3(textureLod(preview, uv + dispersion, blur).r, textureLod(preview, uv, blur).g, textureLod(preview, uv - dispersion, blur).b);
        if (blend > 0.) {
          vec4 clip = projectionMatrix * viewMatrix * vec4(direction, 0.);
          vec2 live = 0.5 + 0.5 * clip.xy / max(0.01, clip.w);
          float border = max(abs(live.x - 0.5), abs(live.y - 0.5));
          light = mix(light, texture2D(island, live).rgb, blend * (1. - smoothstep(0.4, 0.5, border)));
        }
        return light;
      }

      void main() {
        vec3 incident = normalize(ray);
        vec3 up = vec3(0., 1., 0.);
        vec2 p = pane / halfSize;
        vec2 gap = halfSize - abs(pane);
        float edge = min(gap.x, gap.y);
        vec2 roll = 1. - smoothstep(vec2(0.), vec2(0.045), gap);
        vec2 slope = p * (0.06 + 0.115 * p * p + 0.05 * p.yx * p.yx);
        vec2 bevel = sign(p) * roll;
        vec3 normal = normalize(facing + across * (0.45 * slope.x + 0.3 * bevel.x) + up * (0.45 * slope.y + 0.3 * bevel.y));
        float incidence = clamp(dot(-incident, normal), 0., 1.);
        float fresnel = 0.1 + 0.88 * pow(1. - incidence, 3.);
        float rim = 1. - smoothstep(0.005, 0.036, edge);
        vec3 bent = refract(incident, normal, 1. / 1.52);
        float distanceFade = smoothstep(1., 5., length(ray));
        vec3 through = mix(incident, bent, 0.48 + 0.28 * rim);
        vec2 lens = slope * vec2(0.78, 0.8) - 0.27 * bevel;
        lens.y += 0.029 * (p.x * p.x - 0.35) + 0.006 * p.x - 0.047 * p.y * p.x;
        through += across * lens.x + up * (lens.y + 0.08 * distanceFade);
        vec2 dispersion = (projectView(through) - projectView(incident)) * (0.018 + 0.021 * rim);
        vec3 light = transmitted(normalize(through), dispersion, 0.92 + 0.95 * (1. - incidence) + 1.6 * rim);
        float outside = smoothstep(-0.2, 0.45, dot(incident, outward));
        if (outside < 1.) {
          light = mix(textureLod(hall, toHall * through, 2.5).rgb, light, outside);
        }

        vec3 reflection = reflect(incident, normal);
        vec3 reflected = textureLod(hall, toHall * reflection, 1.5).rgb;
        vec3 right = cross(up, outward);
        float window = dot(reflection, normalize(0.67 * outward - 0.67 * right + 0.78 * up));
        float fill = dot(reflection, normalize(0.18 * outward + 0.81 * right + 0.6 * up));
        float ceiling = abs(reflection.y + 0.44 * dot(reflection, outward) + 0.06);
        float lamp = exp(-360. * ceiling * ceiling) * smoothstep(0.75, 0.98, abs(dot(reflection, right)));
        float sheen = exp(-78. * (fill - 0.66) * (fill - 0.66));
        float softbox = 1. - smoothstep(0.028, 0.044, abs(window + 0.04));
        float glint = 1. - smoothstep(0.002, 0.007, abs(window - 0.024));
        float bounce = exp(-40. * (window + 0.24) * (window + 0.24));
        vec3 sky = vec3(0.075, 0.47, 0.92) * (0.24 + 0.9 * smoothstep(-0.65, 0.38, reflection.y));
        reflected += sky + vec3(0.85, 0.95, 1.) * (softbox * 1.94 + glint * 3.2 + 0.32 * bounce + 0.41 * sheen + 0.84 * lamp);
        vec3 tint = exp(-vec3(2.1, 0.66, 0.21) * (1.49 - incidence + rim));
        float caustic = 1. - smoothstep(0.03, 0.25, abs(reflection.y + 0.32 - dot(reflection, outward) * 0.1));
        reflected += vec3(0.015, 0.37, 0.86) * caustic;
        vec3 color = mix(light * tint, reflected, fresnel);
        color *= 0.42 + 0.58 * smoothstep(0., 0.095, edge);
        float polish = exp(-75000. * (edge - 0.019) * (edge - 0.019));
        color += vec3(0.44, 0.95, 1.) * (0.065 * rim + polish * (0.21 + 0.7 * abs(reflection.y)));
        gl_FragColor = vec4(color, mix(0.82, 0.98, max(rim, fresnel)));
      }
    `,
  })
