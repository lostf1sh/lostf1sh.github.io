import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
// One parser for both sides. The build and the browser used to carry their own
// copy of this and could drift on what a valid post looks like.
import { parseFrontmatter } from "../src/utils/frontmatter.js";

const truthy = (value) => value === true || value === "true" || value === "yes";

// Only the feed needs the bodies, and it is a build-time consumer. Keeping them
// out of getPosts is what keeps the manifest the client downloads small.
export const getPostBody = async (rootDir, slug) => {
  const raw = await readFile(path.join(rootDir, "posts", `${slug}.md`), "utf8");
  return parseFrontmatter(raw).content.trim();
};

const readingTime = (body) => {
  const words = body
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
};

export const getPosts = async (rootDir) => {
  const postsDir = path.join(rootDir, "posts");
  const files = (await readdir(postsDir)).filter((file) => file.endsWith(".md"));
  const today = new Date().toISOString().split("T")[0];

  const posts = await Promise.all(
    files.map(async (file) => {
      const content = await readFile(path.join(postsDir, file), "utf8");
      const { frontmatter, content: rawBody } = parseFrontmatter(content);
      const body = rawBody.trim();

      return {
        slug: file.replace(/\.md$/, ""),
        title: frontmatter.title || file.replace(/\.md$/, ""),
        excerpt: frontmatter.excerpt || body.slice(0, 180).replace(/\s+/g, " ").trim(),
        date: frontmatter.date || today,
        tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
        readingTime: readingTime(body),
        draft: truthy(frontmatter.draft),
      };
    }),
  );

  // A file in posts/ used to be live the moment it was committed. `draft: true`
  // keeps a half-written one out, and a date in the future holds a finished one
  // until that day — either way the file can sit in the repo in the meantime.
  return posts
    .filter((post) => !post.draft && post.date <= today)
    .map(({ draft, ...post }) => post)
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .map((post, index) => ({ id: index + 1, ...post }));
};
