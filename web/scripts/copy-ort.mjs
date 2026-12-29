// 글자 읽기 엔진(onnxruntime-web)의 실행 파일을 public/ort 로 복사한다.
// 번들에 넣지 않고 같은 주소에서 직접 내려 주려는 것이다. 다른 회사 CDN 이 멈춰도 읽기가 된다.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "onnxruntime-web", "dist");
const to = join(root, "public", "ort");
const files = ["ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];

if (!existsSync(from)) {
  console.log("onnxruntime-web 이 아직 설치되지 않아 건너뜁니다.");
} else {
  mkdirSync(to, { recursive: true });
  for (const f of files) copyFileSync(join(from, f), join(to, f));
  console.log(`읽기 엔진 파일 ${files.length}개를 public/ort 로 복사했습니다.`);
}
