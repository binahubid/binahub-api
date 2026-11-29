import type { NextConfig } from "next";

const pdfAssets = [
  './public/brand/binahub-wordmark.png',
  './public/fonts/Inter-Regular.ttf',
  './public/fonts/Inter-SemiBold.ttf',
  './public/fonts/Inter-Bold.ttf',
];

const proposalPdfAssets = [
  ...pdfAssets,
  './public/fonts/PlusJakartaSans-*.ttf',
  './public/brand/proposal-cover-diagonal.jpg',
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    ...Object.fromEntries([
      '/api/tbos/export', '/api/admin/program-questionnaires/export', '/api/peta/*',
    ].map(route => [route, pdfAssets])),
    ...Object.fromEntries([
      '/api/konsultan/*', '/api/assessment/worker', '/api/assessment',
      '/api/admin/assessments', '/api/admin/proposals/preview', '/api/proposal/view',
      '/api/discovery/spin/*', '/api/admin/discovery/*',
    ].map(route => [route, proposalPdfAssets])),
    '/api/konsultan/materials/*': [
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/@napi-rs/canvas-linux-x64-gnu/*.node',
    ],
  },
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" },
      ],
    }];
  },
};

export default nextConfig;
