// Runtime configuration (edit WITHOUT rebuilding). Images resolve to R2_BASE_URL + "/" + image_key.
//   local preview : "/media"  (files under web/public/media, copied to dist/media)
//   production    : "https://<your-r2-public-domain>"  (Cloudflare R2 custom domain or r2.dev URL; no trailing slash)
window.APP_CONFIG = {
  R2_BASE_URL: "/media",
};
