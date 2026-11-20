uniform vec2 uMotionBlur;

void mainImage(const in vec4 inputColor, out vec4 outputColor) {
  if (dot(uMotionBlur, uMotionBlur) < 1e-8) {
    outputColor = inputColor;
    return;
  }
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int n = 0; n < 16; ++n) {
    float offset = float(n) / 15.0 - 0.5;
    float weight = 1.0 - abs(offset);
    sum += texture(tDiffuse, clamp(uv + uMotionBlur * offset, vec2(0.0), vec2(1.0))) * weight;
    total += weight;
  }
  outputColor = sum / total;
}
