/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    "@prisma/adapter-libsql",
    "@libsql/client",
    "libsql",
  ],
  // Add empty turbopack config to silence the warning
  // serverExternalPackages handles the externalization
  turbopack: {},
  // Keep webpack config for non-Turbopack builds (e.g., production)
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Ignore non-JS files that shouldn't be imported
      const path = require("path");
      config.module.rules.push({
        test: /\.(md|txt|LICENSE)$/,
        use: {
          loader: path.resolve(__dirname, "webpack-null-loader.js"),
        },
      });
    }

    return config;
  },
};

export default nextConfig;
