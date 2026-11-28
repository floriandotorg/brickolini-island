precision highp float;

uniform sampler2D tCurrent;
uniform sampler2D tHistory;
uniform sampler2D tDepth;
uniform mat4 uReproject;
uniform vec2 uJitter;
uniform bool uReset;

out vec4 outColor;

const float varianceClip = 1.25;
const float stillBlend = 0.08;
const float movingBlend = 0.2;
const float changeFloor = 0.2;
const float changeCeiling = 0.6;

vec3 toYCoCg(vec3 color) {
  return vec3(0.25 * color.r + 0.5 * color.g + 0.25 * color.b, 0.5 * color.r - 0.5 * color.b, -0.25 * color.r + 0.5 * color.g - 0.25 * color.b);
}

vec3 toRgb(vec3 color) {
  float base = color.x - color.z;
  return vec3(base + color.y, color.x + color.z, base - color.y);
}

vec4 sampleHistory(vec2 sampleUv, vec2 size) {
  vec2 position = sampleUv * size;
  vec2 center = floor(position - 0.5) + 0.5;
  vec2 f = position - center;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 uv0 = (center - 1.0) / size;
  vec2 uv3 = (center + 2.0) / size;
  vec2 uv12 = (center + w2 / w12) / size;
  vec4 result = texture(tHistory, vec2(uv0.x, uv0.y)) * w0.x * w0.y;
  result += texture(tHistory, vec2(uv12.x, uv0.y)) * w12.x * w0.y;
  result += texture(tHistory, vec2(uv3.x, uv0.y)) * w3.x * w0.y;
  result += texture(tHistory, vec2(uv0.x, uv12.y)) * w0.x * w12.y;
  result += texture(tHistory, vec2(uv12.x, uv12.y)) * w12.x * w12.y;
  result += texture(tHistory, vec2(uv3.x, uv12.y)) * w3.x * w12.y;
  result += texture(tHistory, vec2(uv0.x, uv3.y)) * w0.x * w3.y;
  result += texture(tHistory, vec2(uv12.x, uv3.y)) * w12.x * w3.y;
  result += texture(tHistory, vec2(uv3.x, uv3.y)) * w3.x * w3.y;
  return max(result, vec4(0.0));
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 current = texelFetch(tCurrent, pixel, 0);
  if (uReset) {
    outColor = current;
    return;
  }
  vec2 size = vec2(textureSize(tCurrent, 0));
  ivec2 limit = ivec2(size) - 1;
  vec2 uv = gl_FragCoord.xy / size;
  vec3 sum = vec3(0.0);
  vec3 squares = vec3(0.0);
  float settled = 0.0;
  vec2 alphaRange = vec2(current.a);
  float closestDepth = 2.0;
  ivec2 closestPixel = pixel;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      ivec2 tapPixel = clamp(pixel + ivec2(x, y), ivec2(0), limit);
      vec4 tap = texelFetch(tCurrent, tapPixel, 0);
      vec3 color = toYCoCg(tap.rgb);
      sum += color;
      squares += color * color;
      settled += color.x * float((2 - abs(x)) * (2 - abs(y)));
      alphaRange = vec2(min(alphaRange.x, tap.a), max(alphaRange.y, tap.a));
      float depth = texelFetch(tDepth, tapPixel, 0).r;
      if (depth < closestDepth) {
        closestDepth = depth;
        closestPixel = tapPixel;
      }
    }
  }
  vec2 closestUv = (vec2(closestPixel) + 0.5) / size;
  vec4 previous = uReproject * vec4(closestUv * 2.0 - 1.0, closestDepth * 2.0 - 1.0, 1.0);
  vec2 motion = previous.xy / previous.w * 0.5 + 0.5 + uJitter - closestUv;
  vec2 historyUv = uv + motion;
  if (previous.w <= 0.0 || any(lessThan(historyUv, vec2(0.0))) || any(greaterThan(historyUv, vec2(1.0)))) {
    outColor = current;
    return;
  }
  vec4 history = sampleHistory(historyUv, size);
  vec3 mean = sum / 9.0;
  vec3 extent = sqrt(max(squares / 9.0 - mean * mean, vec3(0.0))) * varianceClip + 0.0005;
  vec3 offset = toYCoCg(history.rgb) - mean;
  vec3 overshoot = abs(offset) / extent;
  float furthest = max(overshoot.x, max(overshoot.y, overshoot.z));
  vec3 clipped = mean + (furthest > 1.0 ? offset / furthest : offset);
  float blend = mix(stillBlend, movingBlend, clamp(length(motion * size) / 24.0, 0.0, 1.0));
  vec2 halfTexel = 0.5 / size;
  float remembered = 0.25 * (toYCoCg(texture(tHistory, historyUv + vec2(-halfTexel.x, -halfTexel.y)).rgb).x + toYCoCg(texture(tHistory, historyUv + vec2(halfTexel.x, -halfTexel.y)).rgb).x + toYCoCg(texture(tHistory, historyUv + vec2(-halfTexel.x, halfTexel.y)).rgb).x + toYCoCg(texture(tHistory, historyUv + halfTexel).rgb).x);
  float present = settled / 16.0;
  float change = abs(present - remembered) / max(max(present, remembered), 0.02);
  blend = mix(blend, 1.0, smoothstep(changeFloor, changeCeiling, change));
  outColor = vec4(max(toRgb(mix(clipped, toYCoCg(current.rgb), blend)), vec3(0.0)), mix(clamp(history.a, alphaRange.x, alphaRange.y), current.a, blend));
}
