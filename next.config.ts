import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '25mb',
    },
    optimizePackageImports: [
      'lucide-react',
      'recharts',
      'date-fns',
      '@supabase/ssr',
    ],
  },
};

export default nextConfig;
