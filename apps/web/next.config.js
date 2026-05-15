/** @type {import('next').NextConfig} */
const nextConfig = {
  // Prevent webpack from bundling Node-only packages (bullmq, ioredis).
  // They run exclusively in API route server processes.
  serverExternalPackages: ['bullmq', 'ioredis'],
};

module.exports = nextConfig;
