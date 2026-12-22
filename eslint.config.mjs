import next from "eslint-config-next/core-web-vitals"
import ts from "eslint-config-next/typescript"
export default [
  ...next,
  ...ts,
  {
    rules: {
      "no-alert": "error",
      "@next/next/no-img-element": "off",
      "@next/next/no-html-link-for-pages": "off",
    },
  },
  { ignores: [".next/**", ".local/**", "test-output/**", "node_modules/**"] },
]
