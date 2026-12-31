// <define:__ROUTES__>
var define_ROUTES_default = {
  version: 1,
  include: ["/*"],
  exclude: [
    "/assets/*",
    "/newsletters/*",
    "/*.webp",
    "/*.jpg",
    "/*.jpeg",
    "/*.png",
    "/*.svg",
    "/*.ico",
    "/*.gif",
    "/*.pdf",
    "/*.xml",
    "/*.txt",
    "/*.json",
    "/*.js",
    "/*.mjs",
    "/*.css",
    "/*.woff",
    "/*.woff2"
  ]
};

// ../../../opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/pages-dev-pipeline.ts
import worker from "/home/claude/moba-site/.wrangler/tmp/pages-QZitvr/functionsWorker-0.8066494593553082.mjs";
import { isRoutingRuleMatch } from "/opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/pages-dev-util.ts";
export * from "/home/claude/moba-site/.wrangler/tmp/pages-QZitvr/functionsWorker-0.8066494593553082.mjs";
var routes = define_ROUTES_default;
var pages_dev_pipeline_default = {
  fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    for (const exclude of routes.exclude) {
      if (isRoutingRuleMatch(pathname, exclude)) {
        return env.ASSETS.fetch(request);
      }
    }
    for (const include of routes.include) {
      if (isRoutingRuleMatch(pathname, include)) {
        const workerAsHandler = worker;
        if (workerAsHandler.fetch === void 0) {
          throw new TypeError("Entry point missing `fetch` handler");
        }
        return workerAsHandler.fetch(request, env, context);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
export {
  pages_dev_pipeline_default as default
};
//# sourceMappingURL=74vq1qtwmex.js.map
