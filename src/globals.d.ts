/** True in the site build (tinking.app/app): engine in the page, Fields in the browser. Set by esbuild `define`. */
declare const __SITE__: boolean;
declare const __CLOUD__: boolean;
/** Site build: where "About Tinking" in the Field menu goes (build-site.mjs --about, default "/"). Set by esbuild `define`. */
declare const __SITE_ABOUT__: string;
/** The 3D viewer's own script (dist/glb.js), carried by the server build so it can hand it to the page. Set by esbuild `define`; absent in other builds. */
declare const __GLB_JS__: string | undefined;
/** The page's rare parts (dist/rare.js: the Keys sheet, Background), carried the same way. */
declare const __RARE_JS__: string | undefined;
