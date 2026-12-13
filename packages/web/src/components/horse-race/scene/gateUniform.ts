/** Tailor the four views on gate-crew.webp in their original pixel space.
 * Keep the folds, radio, gloves, chin straps and transparent silhouette from
 * the print. Only the cloth changes, so the same mask casts the sun shadow. */
export const gateUniform = /* glsl */ `
  #include <map_fragment>
  vec2 sheet = vec2(vMapUv.x,1.0-vMapUv.y)*2.0;
  float view = floor(sheet.x) + 2.0*floor(sheet.y);
  vec2 printAt = fract(sheet) * vec2(256.0,512.0);
  float x = printAt.x, y = printAt.y;
  vec3 dye = diffuseColor.rgb;
  float light = dot(dye,vec3(0.23,0.65,0.12));
  float hem = view == 3.0 ? 260.0 : view == 1.0 ? 234.0 : 243.0;
  float cuff = view == 1.0 ? 473.0 : view == 3.0 ? 466.0 : 458.0;
  float shoulder = smoothstep(100.0,150.0,y);
  float centre = view == 0.0 ? 139.0 : view == 1.0 ? 105.0 : view == 2.0 ? 126.0 : 141.0;
  float column = x - centre;
  // A green cover for the lookout and a mix of yellow and green at
  // the back. Limit the change to the shell, above the chin strap.
  if (view == 3.0 && y < 58.0) {
    float shell = smoothstep(0.018,0.087,dye.g - dye.b);
    diffuseColor.rgb = mix(dye, vec3(0.055,0.34,0.16)*light, shell);
  } else if (y > 77.0 && y < 473.0) {
    float canvas = smoothstep(0.002,0.026,dye.g - dye.r);
    float glove = smoothstep(0.10,0.21,light) * (1.0-canvas);
    float belt = y - hem + 0.0015*column*column;
    float pants = smoothstep(296.0,299.0,y) * (1.0 - smoothstep(cuff-5.0,cuff+2.0,y));
    float weave = sqrt(max(light,0.0));
    vec3 yellow = vec3(1.0,0.68,0.087) * min(1.14,2.16*weave + 0.027);
    // Dark piping around the armhole and the bottom of the protector.
    // Bow the padded channels slightly around the chest. Filter them
    // away once a channel covers less than a pixel in the start shot.
    float side = view == 0.0 || view == 3.0 ? -column : column;
    float arm = side - mix(41.0,22.0,shoulder) - 0.38*max(0.0,y-143.0);
    if(view == 2.0) arm = abs(column)-mix(47.0,61.0,shoulder);
    float collar = 91.0 + 0.0017 * column*column - y;
    float edge = max(max(arm,collar),belt+3.0);
    float rows = (y + 0.0016*column*column + 2.1*sin(0.078*column+0.025*y))/21.0;
    float fade = 1.0-smoothstep(0.22,0.91,fwidth(rows));
    float pad = fract(rows);
    float seam = 1.0 - smoothstep(0.018,0.13,min(pad,1.0-pad));
    float roll = 1.0 + fade * (0.18*sin(6.283*pad) - 0.49*seam);
    vec3 shirt = mix(dye,vec3(0.19,0.76,0.39)*weave,0.65);
    vec3 vest = vec3(0.15,0.56,0.31) * weave * roll;
    vest *= 1.0 - 0.65*smoothstep(-7.0,-3.0,edge);
    vec3 coat = mix(shirt,vest,1.0-smoothstep(-1.5,1.0,edge));
    vec3 fabric = mix(dye,coat,canvas*smoothstep(78.0,100.0,y));
    diffuseColor.rgb = mix(mix(fabric,yellow,pants),dye,glove);
  }
`;
