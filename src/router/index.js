import { createRouter, createWebHistory } from "vue-router";
import { nextTick } from "vue";
import { updateMeta } from "@/utils/seo";
import { SITE, pages } from "../../scripts/site.mjs";

const components = {
  Home: () => import("@/pages/Home.vue"),
  Blog: () => import("@/pages/Blog.vue"),
  Projects: () => import("@/pages/Projects.vue"),
  Now: () => import("@/pages/Now.vue"),
  Colophon: () => import("@/pages/Colophon.vue"),
};

const routes = [
  ...pages.map(({ path, name, title, description }) => ({
    path,
    name,
    component: components[name],
    meta: { title, description },
  })),
  {
    path: "/:pathMatch(.*)*",
    name: "NotFound",
    component: () => import("@/pages/NotFound.vue"),
    meta: {
      title: "404 Not Found | moli",
    },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(_, __, savedPosition) {
    return savedPosition || { top: 0 };
  },
});

router.beforeEach((to, _, next) => {
  updateMeta({
    title: to.meta.title,
    description: to.meta.description,
    url: `${SITE.url}${to.path}`,
  });
  next();
});

// Cross-fade between pages with the View Transitions API where supported.
// Skips the initial load and honors prefers-reduced-motion; falls back to an
// instant swap everywhere else.
router.beforeResolve((to, from) => {
  if (
    typeof document === "undefined" ||
    typeof document.startViewTransition !== "function" ||
    !from.matched.length ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }

  return new Promise((resolve) => {
    document.startViewTransition(async () => {
      resolve();
      await nextTick();
    });
  });
});

export default router;
