import { handle } from '../../lib/core.js';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
