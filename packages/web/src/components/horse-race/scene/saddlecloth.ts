import type { RaceGrade } from "../../../utils/horseRaceStorage";

// https://www.jra.go.jp/kouza/yougo/w575.html
// 帽色や中継テロップの識別色とは独立。OP は特別競走、無指定は一般競走として扱う。
const white = "#f5f3ee", black = "#18191c", yellow = "#ffdf4c", violet = "#3b2464";
const grades = {
  G1: { cloth: violet, ink: white },
  G2: { cloth: "#892728", ink: white },
  G3: { cloth: "#15503f", ink: white },
  OP: { cloth: black, ink: white },
  "": { cloth: white, ink: black },
} satisfies Record<RaceGrade, Saddlecloth>;
const derby = { cloth: white, ink: black, piping: "#bb9041" };
const classic = { cloth: violet, ink: yellow };

export interface Saddlecloth { cloth: string; ink: string; piping?: string }

export function saddleclothFor(grade: RaceGrade, name: string): Saddlecloth {
  if (grade === "G1") {
    if (/東京優駿|日本ダービー/.test(name)) return derby;
    if (/桜花賞|皐月賞|優駿牝馬|オークス|菊花賞/.test(name)) return classic;
  }
  return grades[grade];
}
