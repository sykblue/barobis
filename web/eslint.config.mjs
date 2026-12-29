import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // 화면에 나오는 그림은 방금 올린 사진(blob 주소)과 글자로 담아 둔 작은 그림뿐이라 next/image 가 줄여 줄 것이 없다
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/**", "test-results/**", "playwright-report/**"]),
]);

export default eslintConfig;
