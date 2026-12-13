// Lit, opaque geometry carries the silhouette in both the beauty and shadow
// passes. Pigment comes from the trouser photo and the neutral portraits.
export const attendantUniform = /* glsl */ `
  if (vGuide.w < 1.5) {
    if (vGuide.w > 0.5) {
      vec3 cloth = texture2D(map, vMapUv).rgb;
      diffuseColor.rgb *= clamp(0.61 + 4.5*cloth.g, 0.66, 1.31);
    }
  } else if (vGuide.w < 2.5) {
    vec3 portrait = texture2D(uStaffFaces, vMapUv).rgb;
    vec3 skin = mix(vec3(0.46,0.236,0.139),portrait,smoothstep(0.03,0.45,vGuide.y));
    diffuseColor.rgb *= skin;
  } else if (vGuide.w < 3.5) {
    // Stitch the nine protector panels into their matching padded ribs.
    float y = vGuide.z;
    float chan = (1.359 - y)*(9.0/0.447);
    float seam = abs(fract(chan + 0.5)-0.5);
    float filterWidth = fwidth(chan);
    float trim = 1.0-smoothstep(0.21,0.84,filterWidth);
    float edge = 1.0-smoothstep(0.03,0.11,seam);
    float zip = (1.0-smoothstep(0.017,0.057,abs(vGuide.x))) * smoothstep(0.6,0.92,vGuide.y);
    float pad = trim * (0.076*sin(chan*6.283)-0.32*edge)*step(y,1.36);
    vec3 weave = texture2D(map,vMapUv).rgb;
    diffuseColor.rgb *= (1.0+pad)*(1.0-0.72*zip)*clamp(0.73+weave.g*3.41,0.73,1.24);
    float welt = 1.0 - smoothstep(0.015,0.055,abs(abs(vGuide.x)-0.78));
    float bound = smoothstep(1.15,1.27,y)*welt;
    diffuseColor.rgb *= 1.0 - 0.57*bound;
  } else if (vGuide.w < 4.5) {
    vec3 trouser = texture2D(map,vMapUv).rgb;
    float fold = clamp(2.59*sqrt(trouser.g)+0.17,0.44,1.27);
    vec3 boot = mix(vec3(0.017,0.014,0.013),trouser,0.33);
    diffuseColor.rgb *= mix(boot,vec3(0.93,0.697,0.192)*fold,smoothstep(0.108,0.118,vGuide.z));
  } else {
    float highlight = 1.0 - smoothstep(0.0,0.52,length(vGuide.xy-vec2(-0.39,0.66)));
    float brim = smoothstep(1.624,1.641,vGuide.z);
    diffuseColor.rgb *= 0.8 + 0.26*highlight + 0.16*brim;
  }
`;
