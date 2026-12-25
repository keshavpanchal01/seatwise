// Stops private or internal project files from being downloaded, even if they are still in the repository.
export async function onRequest({ request, next }) {
  let path = new URL(request.url).pathname;
  try { path = decodeURIComponent(path); } catch (e) { return new Response('Not found', { status: 404 }); }
  path = path.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (/\.(csv|sql|md|toml|env)$|^\/(lib|tests|functions)(\/|$)|\/\.|\.\./.test(path)) return new Response('Not found', { status: 404 });
  return next();
}
