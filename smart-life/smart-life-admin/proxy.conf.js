// Same-origin /api in dev so the SameSite=Strict session and XSRF-TOKEN cookies are sent.
// SL_API_PORT: where the API runs locally (8090 is the compose port).
module.exports = {
  '/api': {target: `http://localhost:${process.env.SL_API_PORT || 8090}`, secure: false, changeOrigin: true, xfwd: true}
};
