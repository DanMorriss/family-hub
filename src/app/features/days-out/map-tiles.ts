/**
 * Where the map's pictures come from: OpenStreetMap's own server, under its usage policy
 * (https://operations.osmfoundation.org/policies/tiles/): keep the credit in view, never fetch
 * ahead or for offline, and keep sending the site's address (Referrer-Policy in vercel.json).
 * The console shows Leaflet's blank stand-in image being blocked when it drops a picture part
 * way through: harmless, so the policy isn't loosened for it.
 * Moving to another server means changing img-src in vercel.json too.
 */
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
