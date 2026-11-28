uniform float uTransitionTicks;
uniform sampler2D uColumnOrder;
uniform sampler2D uRowShifts;

void mainImage(const in vec4 inputColor, out vec4 outputColor) {
  outputColor = inputColor;
  if (uTransitionTicks <= 0.0) {
    return;
  }
  vec2 uv = gl_FragCoord.xy / texSize;
  vec2 pixel = floor(vec2(uv.x, 1.0 - uv.y) * vec2(640.0, 480.0));
  float blockSize = 10.0;
  vec2 grid = vec2(640.0, 480.0) / blockSize;
  vec2 block = floor(pixel / blockSize);
  float shift = texture(uRowShifts, vec2((block.y + 0.5) / grid.y, 0.5)).r;
  float col = mod(block.x - shift + grid.x, grid.x);
  float order = texture(uColumnOrder, vec2((col + 0.5) / grid.x, 0.5)).r;
  if (order < 4.0 * uTransitionTicks) {
    vec2 samplePixel = block * blockSize + 0.5;
    outputColor = texture(tDiffuse, vec2(samplePixel.x / 640.0, 1.0 - samplePixel.y / 480.0));
  }
}
