import { onRequestPost as __api_admin_reply_js_onRequestPost } from "/home/claude/moba-site/functions/api/admin-reply.js"
import { onRequestPost as __api_order_js_onRequestPost } from "/home/claude/moba-site/functions/api/order.js"
import { onRequestPost as __api_send_receipt_js_onRequestPost } from "/home/claude/moba-site/functions/api/send-receipt.js"
import { onRequest as __api_admin_reply_js_onRequest } from "/home/claude/moba-site/functions/api/admin-reply.js"
import { onRequest as __api_order_js_onRequest } from "/home/claude/moba-site/functions/api/order.js"
import { onRequest as __api_send_receipt_js_onRequest } from "/home/claude/moba-site/functions/api/send-receipt.js"
import { onRequest as ___middleware_js_onRequest } from "/home/claude/moba-site/functions/_middleware.js"

export const routes = [
    {
      routePath: "/api/admin-reply",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_admin_reply_js_onRequestPost],
    },
  {
      routePath: "/api/order",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_order_js_onRequestPost],
    },
  {
      routePath: "/api/send-receipt",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_send_receipt_js_onRequestPost],
    },
  {
      routePath: "/api/admin-reply",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_admin_reply_js_onRequest],
    },
  {
      routePath: "/api/order",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_order_js_onRequest],
    },
  {
      routePath: "/api/send-receipt",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_send_receipt_js_onRequest],
    },
  {
      routePath: "/",
      mountPath: "/",
      method: "",
      middlewares: [___middleware_js_onRequest],
      modules: [],
    },
  ]