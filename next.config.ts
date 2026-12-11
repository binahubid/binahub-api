import type { NextConfig } from "next";

const pdfAssets = [
  './public/brand/binahub-wordmark.png',
  './public/brand/binahub-wordmark-tagline.png',
  './public/fonts/Inter-Regular.ttf',
  './public/fonts/Inter-SemiBold.ttf',
  './public/fonts/Inter-Bold.ttf',
  './public/fonts/PlusJakartaSans-*.ttf',
  './public/brand/proposal-cover-diagonal.jpg',
  './public/brand/report-section-folds.jpg',
  './public/brand/diagnosis-consultation-qr.png',
];
const proposalAssets = [...pdfAssets, './public/brand/proposal-templates/*.jpg', './public/brand/slide-pdfs/*'];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    ...Object.fromEntries([
      '/api/tbos/export', '/api/admin/program-questionnaires/export', '/api/peta/*',
      '/api/assessment', '/api/admin/assessments',
    ].map(route => [route, pdfAssets])),
    ...Object.fromEntries([
      '/api/discovery/spin/**', '/api/admin/discovery', '/api/admin/discovery/**', '/api/assessment/worker',
      '/api/admin/proposals/preview', '/api/proposal/view', '/api/konsultan/**',
    ].map(route => [route, proposalAssets])),
    '/api/konsultan/*/documents': [...pdfAssets, './private/pdf-fonts/*.ttf'],
    '/api/admin/consultants/skp': [...pdfAssets, './private/pdf-fonts/*.ttf'],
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
        { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https://api.binahub.id data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" },
      ],
    }];
  },
};

export default nextConfig;
