export const TERRAIN_VERTEX_SHADER = /* glsl */ `
  uniform float uHeightScale;
  uniform sampler2D uHeightTex;
  uniform float uTexelSize;

  varying vec2 vUv;
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    float h = texture2D(uHeightTex, uv).r;
    vHeight = h;

    // Central difference normal in world space
    float hL = texture2D(uHeightTex, uv + vec2(-uTexelSize, 0.0)).r;
    float hR = texture2D(uHeightTex, uv + vec2(uTexelSize, 0.0)).r;
    float hD = texture2D(uHeightTex, uv + vec2(0.0, -uTexelSize)).r;
    float hU = texture2D(uHeightTex, uv + vec2(0.0, uTexelSize)).r;

    float stepWorld = uTexelSize * 12.0;
    vec3 n = normalize(vec3((hL - hR) * uHeightScale, 2.0 * stepWorld, (hD - hU) * uHeightScale));
    vNormal = n;

    vec3 pos = position;
    pos.y = h * uHeightScale;
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uHeightScale;
  uniform float uSeaLevel;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform int uRenderMode;
  uniform float uSection;
  uniform sampler2D uDataTex; // R = flux, G = water, B = erosion delta mapped 0..1

  varying vec2 vUv;
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  vec3 samplePalette(float t) {
    // Hypsometric scientific ramp: deep slate -> moss -> ochre -> terracotta -> alabaster
    vec3 c0 = vec3(0.09, 0.17, 0.25);
    vec3 c1 = vec3(0.18, 0.36, 0.34);
    vec3 c2 = vec3(0.45, 0.52, 0.33);
    vec3 c3 = vec3(0.73, 0.55, 0.33);
    vec3 c4 = vec3(0.64, 0.34, 0.25);
    vec3 c5 = vec3(0.92, 0.90, 0.87);

    if (t < 0.2) return mix(c0, c1, t / 0.2);
    if (t < 0.42) return mix(c1, c2, (t - 0.2) / 0.22);
    if (t < 0.64) return mix(c2, c3, (t - 0.42) / 0.22);
    if (t < 0.84) return mix(c3, c4, (t - 0.64) / 0.2);
    return mix(c4, c5, clamp((t - 0.84) / 0.16, 0.0, 1.0));
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);

    vec3 data = texture2D(uDataTex, vUv).rgb;
    float flux = data.r;
    float waterDepth = data.g;
    float delta = data.b * 2.0 - 1.0; // -1..+1

    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float micro = valueNoise(vUv * 42.0) * 0.5 + valueNoise(vUv * 96.0) * 0.5;
    float h = vHeight;
    float aboveSea = h - uSeaLevel;

    // Sedimentary rock strata banding revealed strongly on steeper cliffs
    float strata = sin(h * 74.0 + micro * 1.4) * 0.5 + 0.5;
    vec3 strataTint = mix(vec3(0.28, 0.24, 0.21), vec3(0.56, 0.48, 0.40), strata);

    // Base geological biomes — rich, high-contrast alpine palette
    vec3 seabed = mix(vec3(0.04, 0.09, 0.13), vec3(0.11, 0.21, 0.23), smoothstep(0.0, uSeaLevel, h));
    vec3 shore = vec3(0.49, 0.42, 0.31);
    vec3 meadow = mix(vec3(0.14, 0.24, 0.14), vec3(0.24, 0.32, 0.17), micro);
    vec3 upland = mix(vec3(0.28, 0.29, 0.19), vec3(0.36, 0.31, 0.22), micro);
    vec3 alpineScree = mix(vec3(0.25, 0.23, 0.21), vec3(0.38, 0.35, 0.31), micro);
    vec3 snow = vec3(0.84, 0.87, 0.91);

    vec3 albedo = seabed;
    if (aboveSea > -0.005) {
      float tShore = smoothstep(-0.005, 0.04, aboveSea);
      float tMeadow = smoothstep(0.032, 0.13, aboveSea);
      float tUpland = smoothstep(0.18, 0.34, aboveSea);
      float tRock = smoothstep(0.32, 0.54, aboveSea + slope * 0.46);
      float tSnow = smoothstep(0.70, 0.86, h + (micro - 0.5) * 0.06) * smoothstep(0.48, 0.14, slope);

      albedo = mix(seabed, shore, tShore);
      albedo = mix(albedo, meadow, tMeadow);
      albedo = mix(albedo, upland, tUpland);
      albedo = mix(albedo, alpineScree, tRock);
      albedo = mix(albedo, strataTint * 0.82, smoothstep(0.16, 0.52, slope) * 0.82);
      albedo = mix(albedo, snow, tSnow);
    }

    // Crisp river channels confined to true drainage valleys
    float riverSignal = flux * 0.95 + waterDepth * 2.2;
    float streamMask = smoothstep(0.56, 0.84, riverSignal) * smoothstep(-0.01, 0.025, aboveSea);
    vec3 streamColor = mix(vec3(0.06, 0.26, 0.35), vec3(0.18, 0.62, 0.70), smoothstep(0.62, 0.96, flux));
    float flowShimmer = sin(vUv.y * 92.0 - uTime * 3.6 + vUv.x * 46.0) * 0.03;
    albedo = mix(albedo, streamColor + flowShimmer, streamMask * 0.86);

    // Lighting model: dramatic golden-hour side light + cool sky fill + crisp micro-occlusion
    float ndl = max(dot(N, L), 0.0);
    float ndlSoft = max(dot(N, L) * 0.5 + 0.5, 0.0);
    float hemi = N.y * 0.5 + 0.5;
    float ao = clamp(0.62 + 0.38 * N.y + (h - 0.25) * 0.15, 0.5, 1.0);

    vec3 sunColor = mix(vec3(1.0, 0.68, 0.38), vec3(1.0, 0.91, 0.78), clamp(L.y * 1.7, 0.0, 1.0));
    vec3 skyColor = vec3(0.32, 0.45, 0.62);
    vec3 groundBounce = vec3(0.08, 0.07, 0.06);

    vec3 ambient = mix(groundBounce, skyColor, hemi) * 0.36 * ao;
    vec3 diffuse = sunColor * (ndl * 0.92 + ndlSoft * 0.06);

    float specPow = mix(18.0, 96.0, streamMask);
    float specStrength = mix(0.04, 0.65, streamMask);
    float spec = pow(max(dot(N, H), 0.0), specPow) * specStrength * ndl;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0) * mix(0.03, 0.28, streamMask);

    vec3 color = albedo * (ambient + diffuse) + sunColor * spec + skyColor * fresnel;

    // Scientific view overlays
    if (uRenderMode == 1) {
      // Topographic contours
      vec3 hyps = samplePalette(clamp(h * 1.05, 0.0, 1.0));
      float contourFreq = 26.0;
      float line = abs(fract(h * contourFreq) - 0.5);
      float majorLine = abs(fract(h * contourFreq * 0.25) - 0.5);
      float contour = 1.0 - smoothstep(0.0, 0.075, line);
      float major = 1.0 - smoothstep(0.0, 0.055, majorLine);
      vec3 litHyps = hyps * (ambient * 1.05 + diffuse * 0.85);
      color = mix(litHyps, vec3(0.06, 0.08, 0.10), contour * 0.42);
      color = mix(color, vec3(0.95, 0.89, 0.76), major * 0.68);
    } else if (uRenderMode == 2) {
      // Watershed / hydrology focus
      vec3 baseTopo = vec3(0.11, 0.13, 0.16) * (0.65 + ndl * 0.75);
      float ridge = smoothstep(0.22, 0.8, h) * 0.18;
      float net = smoothstep(0.05, 0.62, flux);
      float core = smoothstep(0.32, 0.92, flux);
      vec3 flowCol = mix(vec3(0.07, 0.40, 0.54), vec3(0.36, 0.93, 0.90), core);
      color = baseTopo + vec3(ridge * 0.85, ridge * 0.9, ridge) + flowCol * net * 1.15;
    } else if (uRenderMode == 3) {
      // Erosion / deposition delta heatmap
      vec3 neutral = mix(vec3(0.14, 0.16, 0.18), vec3(0.28, 0.30, 0.32), ndl);
      float erodeAmt = clamp(-delta * 18.0, 0.0, 1.0);
      float depositAmt = clamp(delta * 18.0, 0.0, 1.0);
      vec3 erodeCol = mix(vec3(0.75, 0.28, 0.16), vec3(1.0, 0.66, 0.26), erodeAmt);
      vec3 depCol = mix(vec3(0.12, 0.56, 0.68), vec3(0.55, 0.96, 0.92), depositAmt);
      color = neutral;
      color = mix(color, erodeCol, erodeAmt * 0.92);
      color = mix(color, depCol, depositAmt * 0.92);
    }

    // Subtle aerial perspective fade near far corners
    float edgeFade = smoothstep(0.68, 0.98, max(abs(vUv.x - 0.5) * 2.0, abs(vUv.y - 0.5) * 2.0));
    color = mix(color, color * 0.88, edgeFade * 0.35);

    // ACES-inspired filmic tonemap & sRGB gamma
    color = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
    color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
    float width = max(fwidth(vUv.y), 0.0001);
    float line = 1.0 - smoothstep(0.5 * width, 1.5 * width, abs(vUv.y - uSection));
    gl_FragColor = vec4(mix(color, vec3(1.0, 0.78, 0.4), line), 1.0);
  }
`;

export const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float edgeMask = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    pos.y += (sin(pos.x * 2.4 + uTime * 1.1) * 0.01 + cos(pos.z * 2.9 - uTime * 0.85) * 0.01) * edgeMask;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uHeightTex;
  uniform float uSeaLevel;
  uniform vec3 uSunDir;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float terrainH = texture2D(uHeightTex, vUv).r;
    float depth = uSeaLevel - terrainH;
    if (depth < -0.004) discard;

    vec3 N = normalize(vec3(
      sin(vUv.x * 55.0 + uTime * 1.6) * 0.035,
      1.0,
      cos(vUv.y * 58.0 - uTime * 1.3) * 0.035
    ));
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    float spec = pow(max(dot(N, H), 0.0), 96.0) * 0.9;

    vec3 shallow = vec3(0.09, 0.30, 0.36);
    vec3 deep = vec3(0.03, 0.09, 0.16);
    vec3 skyReflect = vec3(0.24, 0.38, 0.54);

    vec3 col = mix(shallow, deep, smoothstep(0.0, 0.22, depth));
    col = mix(col, skyReflect, fresnel * 0.42);

    // Delicate shoreline foam
    float foam = (1.0 - smoothstep(0.0, 0.018, abs(depth))) *
                 (0.55 + 0.45 * sin(vUv.x * 90.0 + uTime * 2.0 + vUv.y * 75.0));
    col = mix(col, vec3(0.76, 0.84, 0.88), foam * 0.42);
    col += vec3(1.0, 0.88, 0.72) * spec * 0.45;

    float alpha = mix(0.55, 0.88, smoothstep(0.0, 0.14, depth));
    float specFade = 1.0 - smoothstep(0.42, 0.5, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));
    gl_FragColor = vec4(col * (0.85 + 0.15 * specFade), alpha);
  }
`;
