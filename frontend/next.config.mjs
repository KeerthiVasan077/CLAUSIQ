/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  turbopack: {},
  webpack: (config) => {
    // Required by pdfjs-dist / react-pdf in Next.js builds
    config.resolve.alias.canvas = false;
    return config;
  },
};

export default nextConfig;
