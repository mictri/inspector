// Vercel Serverless Function entrypoint.
// Toàn bộ Express app (server/index.js) được export làm handler,
// vercel.json rewrite mọi /api/* về đây.
import app from '../server/index.js';

export default app;
