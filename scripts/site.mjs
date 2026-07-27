// Single source of truth for the site's static pages. The router builds its
// routes from this, SiteNav builds its links, and the build script generates
// sitemap.xml, feed.xml, and llms.txt from it. Add a page here and every one
// of those picks it up.

export const SITE = {
  url: "https://moli.codes",
  name: "moli.codes",
  author: "moli",
  description:
    "moli's personal site: projects, blog posts, live status, music, and developer notes.",
  language: "en",
};

// path     — vue-router path
// name     — route name (also the key for the component map in the router)
// url      — canonical url for sitemap/llms.txt, when it differs from `path`
// nav      — label in the primary nav; omit to keep the page out of the nav
// summary  — one-line blurb for llms.txt
export const pages = [
  {
    path: "/",
    name: "Home",
    title: "moli - developer, blog & portfolio",
    description:
      "moli's personal site: projects, blog posts, live status, music, and developer notes.",
    summary: "live status, now playing, quick links",
  },
  {
    path: "/blog/:slug?",
    url: "/blog",
    name: "Blog",
    nav: "blog",
    title: "Blog | moli",
    description: "Thoughts on code, tools, and random stuff.",
    summary: "all posts",
  },
  {
    path: "/projects",
    name: "Projects",
    nav: "projects",
    title: "Projects | moli",
    description: "Open source projects and experiments.",
    summary: "selected work",
  },
  {
    path: "/now",
    name: "Now",
    nav: "now",
    title: "Now | moli",
    description: "What I'm currently working on.",
    summary: "what moli is up to right now",
  },
  {
    path: "/colophon",
    name: "Colophon",
    title: "Colophon | moli",
    description: "How this site is built — the stack, the live data, and the edge.",
    summary: "how this site is built",
  },
];

export const pageUrl = (page) => page.url ?? page.path;

export const navItems = pages
  .filter((page) => page.nav)
  .map((page) => ({ name: page.name, path: pageUrl(page), label: page.nav }));
