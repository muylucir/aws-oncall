import type { NextConfig } from "next";
import { resolve } from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: resolve(__dirname, "../"),
  transpilePackages: [
    "@cloudscape-design/components",
    "@cloudscape-design/design-tokens",
    "@cloudscape-design/collection-hooks",
    "@cloudscape-design/component-toolkit",
    "@cloudscape-design/theming-runtime",
  ],
};

export default nextConfig;
