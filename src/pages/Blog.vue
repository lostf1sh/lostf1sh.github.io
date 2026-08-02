<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { motion } from "motion-v";
import "prismjs/themes/prism-tomorrow.css";
import "@/assets/prism-light.css";
import SiteNav from "@/components/SiteNav.vue";
import SiteFooter from "@/components/SiteFooter.vue";
import {
    getAllPosts,
    getPostBySlug,
    getRelatedPosts,
    getSearchIndex,
    formatDate,
} from "@/services/blogService";
import { recordView } from "@/services/viewsService";
import { updateMeta } from "@/utils/seo";
import { staggerContainer, fadeUp } from "@/utils/motion";

const posts = getAllPosts();
const view = ref("list"); // list | post | missing
const missingSlug = ref("");
const currentPost = ref(null);
const viewCount = ref(null);
const renderedHtml = ref("");
const postHeadings = ref([]);
const articleContentRef = ref(null);
const toastMessage = ref("");
let toastTimeoutId = null;
let PrismInstance = null;
let renderPostFn = null;

const renderPostHtml = async (content) => {
    if (!renderPostFn) {
        ({ renderPost: renderPostFn } = await import("@/utils/markdown"));
    }
    return renderPostFn(content);
};

const searchQuery = ref("");
const activeTag = ref("");

const readingProgress = ref(0);
const activeHeadingId = ref("");
let scrollFrame = 0;
let headingEls = [];

const updateReadingProgress = () => {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    readingProgress.value = docHeight > 0 ? Math.min((window.scrollY / docHeight) * 100, 100) : 0;
};

const updateActiveHeading = () => {
    if (!headingEls.length) return;
    let current = headingEls[0].id;
    for (const el of headingEls) {
        if (el.getBoundingClientRect().top > 120) break;
        current = el.id;
    }
    activeHeadingId.value = current;
};

// One frame in flight at a time. Scroll fires far more often than the screen
// refreshes, and without this every event queued its own callback.
const onScroll = () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        updateReadingProgress();
        updateActiveHeading();
    });
};

const route = useRoute();
const router = useRouter();

const asSlug = (value) => (typeof value === "string" ? value : "");
const postPath = (slug) => `/blog/${slug}`;

const tagFilters = computed(() => {
    const counts = new Map();
    posts.forEach((p) => p.tags.forEach((t) => {
        const tag = t.toLowerCase();
        counts.set(tag, (counts.get(tag) || 0) + 1);
    }));
    return [...counts.entries()]
        .filter(([tag, count]) => count > 1 || tag === activeTag.value)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([tag]) => tag);
});

// Titles and tags match instantly off the manifest. The bodies live in separate
// chunks, so the full-text index is only fetched once someone actually types —
// until it lands, search quietly stays a metadata search.
const searchIndex = ref(null);
let searchIndexPromise = null;

const ensureSearchIndex = () => {
    searchIndexPromise ??= getSearchIndex()
        .then((index) => { searchIndex.value = index; })
        .catch(() => { searchIndexPromise = null; });
};

const filteredPosts = computed(() => {
    const q = searchQuery.value.trim().toLowerCase();
    return posts.filter((p) => {
        if (activeTag.value && !p.tags.some((t) => t.toLowerCase() === activeTag.value)) return false;
        if (!q) return true;
        if (`${p.title} ${p.excerpt} ${p.tags.join(" ")}`.toLowerCase().includes(q)) return true;
        return searchIndex.value?.[p.slug]?.includes(q) ?? false;
    });
});

const searchingBodies = computed(() => Boolean(searchQuery.value.trim()) && searchIndex.value === null);

const syncFilterQuery = () => {
    const nextQuery = { ...route.query };
    if (activeTag.value) nextQuery.tag = activeTag.value;
    else delete nextQuery.tag;

    const q = searchQuery.value.trim();
    if (q) nextQuery.q = q;
    else delete nextQuery.q;

    router.replace({ query: nextQuery }).catch(() => { });
};

const toggleTag = (tag) => {
    activeTag.value = activeTag.value === tag ? "" : tag;
    syncFilterQuery();
};

const clearFilters = () => {
    searchQuery.value = "";
    activeTag.value = "";
    syncFilterQuery();
};

let searchSyncId = null;

watch(searchQuery, (q) => {
    if (q.trim()) ensureSearchIndex();
    if (view.value !== "list") return;
    if (searchSyncId) clearTimeout(searchSyncId);
    searchSyncId = setTimeout(syncFilterQuery, 300);
});

const adjacentPosts = computed(() => {
    if (!currentPost.value) return { prev: null, next: null };
    const idx = posts.findIndex((p) => p.slug === currentPost.value.slug);
    return {
        prev: idx < posts.length - 1 ? posts[idx + 1] : null,
        next: idx > 0 ? posts[idx - 1] : null,
    };
});

const relatedPosts = computed(() => {
    if (!currentPost.value) return [];
    return getRelatedPosts(currentPost.value.slug, 3);
});

const tocItems = computed(() => {
    const items = postHeadings.value.filter((item) => item.depth === 2 || item.depth === 3);
    if (items.length > 12) {
        const topLevel = items.filter((item) => item.depth === 2);
        if (topLevel.length >= 3) return topLevel;
    }
    return items;
});

const showToc = computed(() => tocItems.value.length >= 3);

const scrollToHeading = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    history.replaceState(history.state, "", `#${id}`);
};

// Where the reader was in the list before opening a post. Coming back to the
// top of a list you had scrolled halfway down loses your place.
let listScrollY = 0;

const openPost = async (slug) => {
    if (view.value === "list") listScrollY = window.scrollY;

    const meta = posts.find((p) => p.slug === slug);
    if (!meta) {
        currentPost.value = null;
        renderedHtml.value = "";
        postHeadings.value = [];
        missingSlug.value = slug;
        view.value = "missing";
        updateMeta({
            title: "not found | moli.codes",
            description: "That post does not exist.",
            url: `https://moli.codes/blog/${slug}`,
        });
        return;
    }

    currentPost.value = { ...meta, content: "" };
    renderedHtml.value = "";
    postHeadings.value = [];
    headingEls = [];
    activeHeadingId.value = "";
    view.value = "post";
    // Instant, not smooth: from the bottom of a long list a smooth scroll means
    // watching the page fly past before the post you asked for shows up.
    window.scrollTo({ top: 0, behavior: "auto" });

    viewCount.value = null;
    recordView(slug).then((views) => {
        if (currentPost.value?.slug === slug) viewCount.value = views;
    });

    // ?post=slug is the old link shape; rewrite it to the real path.
    if (route.query.post) {
        const nextQuery = { ...route.query };
        delete nextQuery.post;
        router.replace({ name: "Blog", params: { slug }, query: nextQuery });
    }
    updateMeta({
        title: `${meta.title} | moli.codes`,
        description: meta.excerpt,
        url: `https://moli.codes/blog/${slug}`,
        image: `https://moli.codes/og/${slug}.png`,
    });

    const post = await getPostBySlug(slug);
    if (!post || currentPost.value?.slug !== slug) return;
    currentPost.value = post;
    const rendered = await renderPostHtml(post.content);
    renderedHtml.value = rendered.html;
    postHeadings.value = rendered.headings;
    void highlightCodeBlocks();
};

const showList = async () => {
    view.value = "list";
    currentPost.value = null;
    renderedHtml.value = "";
    postHeadings.value = [];
    headingEls = [];
    missingSlug.value = "";
    readingProgress.value = 0;
    updateMeta({
        title: "Blog | moli.codes",
        description: "Thoughts on code, tools, and random stuff.",
        url: "https://moli.codes/blog",
    });
    await nextTick();
    // The router does its own scroll restore on every navigation; land after it.
    requestAnimationFrame(() => window.scrollTo({ top: listScrollY, behavior: "auto" }));
};

// Filters survive a trip into a post and back out again.
const listQuery = computed(() => {
    const query = {};
    if (activeTag.value) query.tag = activeTag.value;
    const q = searchQuery.value.trim();
    if (q) query.q = q;
    return query;
});

const ensurePostEnhancers = async () => {
    if (PrismInstance) return;
    // Core must evaluate first: language components reference the global Prism.
    // Core already bundles markup, css, clike, and javascript.
    const prismModule = await import("prismjs");
    await Promise.all([
        import("prismjs/components/prism-python"),
        import("prismjs/components/prism-bash"),
    ]);
    PrismInstance = prismModule.default;
};

const copyCodeBlock = async (button) => {
    const codeEl = document.getElementById(button.getAttribute("data-copy-target"));
    if (!codeEl) return;
    try {
        await navigator.clipboard.writeText(codeEl.textContent);
        toastMessage.value = "copied";
        if (toastTimeoutId) clearTimeout(toastTimeoutId);
        toastTimeoutId = setTimeout(() => { toastMessage.value = ""; }, 2200);
    } catch { }
};

const isPlainClick = (e) => !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0;

const handleArticleClick = (e) => {
    const button = e.target.closest("[data-copy-target]");
    if (button) {
        void copyCodeBlock(button);
        return;
    }

    // A link to another page of this site inside a post is still this app —
    // route it instead of reloading the whole thing. Modified clicks are left
    // to the browser so cmd-click still opens a tab.
    const link = e.target.closest("a[href]");
    if (!link || link.target === "_blank" || !isPlainClick(e)) return;
    const href = link.getAttribute("href");
    if (!href?.startsWith("/") || href.startsWith("//")) return; // // is another origin
    e.preventDefault();
    router.push(href);
};

const highlightCodeBlocks = async () => {
    await ensurePostEnhancers();
    await nextTick();
    if (PrismInstance && articleContentRef.value) {
        PrismInstance.highlightAllUnder(articleContentRef.value);
    }
    headingEls = articleContentRef.value
        ? [...articleContentRef.value.querySelectorAll("h2[id], h3[id]")]
        : [];
    updateActiveHeading();
};

const progressPercent = computed(() => Math.round(readingProgress.value));

// ← and → walk the archive from inside a post, the way the older/newer links do.
const handleKeydown = (e) => {
    if (view.value !== "post" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = e.target;
    const tag = target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || target?.isContentEditable) return;

    const destination =
        e.key === "ArrowLeft" ? adjacentPosts.value.prev :
        e.key === "ArrowRight" ? adjacentPosts.value.next : null;
    if (!destination) return;
    e.preventDefault();
    router.push(postPath(destination.slug));
};

onMounted(() => {
    activeTag.value = asSlug(route.query.tag).toLowerCase();
    searchQuery.value = asSlug(route.query.q);
    if (searchQuery.value.trim()) ensureSearchIndex();
    const slug = asSlug(route.params.slug) || asSlug(route.query.post);
    if (slug) openPost(slug);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", handleKeydown);
});

onBeforeUnmount(() => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("keydown", handleKeydown);
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    if (searchSyncId) clearTimeout(searchSyncId);
});

watch(articleContentRef, (el, _, onCleanup) => {
    if (el) {
        el.addEventListener("click", handleArticleClick);
        void highlightCodeBlocks();
        onCleanup(() => { el.removeEventListener("click", handleArticleClick); });
    }
});

watch(
    () => [route.params.slug, route.query.post],
    ([slugParam, postQuery], prev) => {
        const currentSlug = asSlug(slugParam) || asSlug(postQuery);
        const previousSlug = asSlug(prev?.[0]) || asSlug(prev?.[1]);
        if (currentSlug && currentSlug !== previousSlug) openPost(currentSlug);
        else if (!currentSlug && view.value !== "list") showList();
    },
);

const listContainer = staggerContainer(0.05);
</script>

<template>
    <Teleport to="body">
        <div v-if="view === 'post' && currentPost" class="fixed top-0 left-0 w-full z-[9998] h-[2px] bg-ink-surface/30">
            <div class="h-full bg-ink-mint/70 transition-[width] duration-150" :style="{ width: progressPercent + '%' }"></div>
        </div>
    </Teleport>

    <Teleport to="body">
        <div v-if="toastMessage" class="copy-toast" role="status" aria-live="polite">{{ toastMessage }}</div>
    </Teleport>

    <div class="w-full min-h-[100dvh]">
        <div class="max-w-2xl mx-auto px-6 pt-12 pb-16">
            <SiteNav />

            <motion.main
                v-if="view === 'list'"
                key="list"
                :variants="listContainer"
                initial="hidden"
                animate="visible"
                class="mt-12"
            >
                <motion.h1 :variants="fadeUp" class="text-3xl md:text-4xl font-medium tracking-tight text-ink-text">
                    writing
                </motion.h1>
                <motion.p :variants="fadeUp" class="mt-2 text-ink-subtle">
                    {{ posts.length }} notes on code, tools, and the systems i build.
                    <span class="text-ink-subtle/50">·</span>
                    <a href="/feed.xml" class="text-ink-subtle hover:text-ink-mint transition-colors underline decoration-ink-surface underline-offset-2">rss</a>
                </motion.p>

                <motion.div v-if="posts.length" :variants="fadeUp" class="mt-8">
                    <input
                        v-model="searchQuery"
                        type="search"
                        placeholder="search posts"
                        aria-label="Search posts"
                        class="blog-search"
                    />
                    <div v-if="tagFilters.length" class="mt-4 flex flex-wrap gap-x-3 gap-y-1.5">
                        <button
                            v-for="tag in tagFilters"
                            :key="tag"
                            type="button"
                            @click="toggleTag(tag)"
                            class="text-xs transition-colors cursor-pointer"
                            :class="activeTag === tag ? 'text-ink-mint' : 'text-ink-subtle hover:text-ink-text'"
                            :aria-pressed="activeTag === tag"
                        >
                            #{{ tag }}
                        </button>
                    </div>
                </motion.div>

                <div v-if="posts.length && !filteredPosts.length" class="mt-8 text-sm text-ink-subtle">
                    <template v-if="searchingBodies">searching…</template>
                    <template v-else>
                        no posts match.
                        <button @click="clearFilters" class="text-ink-mint ml-1 cursor-pointer">clear</button>
                    </template>
                </div>

                <div v-else-if="!posts.length" class="mt-10 text-sm text-ink-subtle">nothing here yet.</div>

                <motion.div v-else :variants="fadeUp" class="mt-6 divide-y divide-ink-surface/30">
                    <router-link
                        v-for="post in filteredPosts"
                        :key="post.id"
                        :to="postPath(post.slug)"
                        class="group w-full text-left py-4 block"
                    >
                        <div class="flex items-baseline justify-between gap-4">
                            <span class="text-ink-text group-hover:text-ink-mint transition-colors leading-snug">
                                {{ post.title }}
                            </span>
                            <time :datetime="post.date" class="text-sm text-ink-subtle flex-shrink-0">
                                {{ formatDate(post.date) }}<span class="hidden sm:inline" v-if="post.readingTime"> · {{ post.readingTime }} min</span>
                            </time>
                        </div>
                    </router-link>
                </motion.div>
            </motion.main>

            <main v-else-if="view === 'post' && currentPost" key="post" class="mt-12 post-detail-enter">
                <router-link :to="{ name: 'Blog', params: { slug: undefined }, query: listQuery }" class="text-sm text-ink-subtle hover:text-ink-mint transition-colors">
                    ← writing
                </router-link>

                <header class="mt-6">
                    <h1 class="text-2xl md:text-3xl font-medium tracking-tight text-ink-text leading-tight">
                        {{ currentPost.title }}
                    </h1>
                    <div class="mt-3 text-sm text-ink-subtle">
                        {{ formatDate(currentPost.date) }}<template v-if="currentPost.readingTime"> · {{ currentPost.readingTime }} min read</template><template v-if="viewCount !== null"> · {{ viewCount.toLocaleString() }} {{ viewCount === 1 ? "view" : "views" }}</template>
                    </div>
                </header>

                <nav v-if="showToc" class="mt-8 border-l border-ink-surface pl-4" aria-label="Table of contents">
                    <div class="text-xs text-ink-subtle/80 mb-2">contents</div>
                    <ol class="space-y-1">
                        <li v-for="item in tocItems" :key="item.id" :class="item.depth === 3 ? 'pl-4' : ''">
                            <a
                                :href="`#${item.id}`"
                                @click.prevent="scrollToHeading(item.id)"
                                class="text-sm transition-colors"
                                :class="activeHeadingId === item.id ? 'text-ink-mint' : 'text-ink-subtle hover:text-ink-text'"
                                :aria-current="activeHeadingId === item.id ? 'true' : undefined"
                            >{{ item.text }}</a>
                        </li>
                    </ol>
                </nav>

                <article
                    ref="articleContentRef"
                    class="prose-blog mt-8"
                    v-html="renderedHtml"
                ></article>

                <nav class="mt-14 grid sm:grid-cols-2 gap-4 border-t border-ink-surface/40 pt-6">
                    <router-link
                        v-if="adjacentPosts.prev"
                        :to="postPath(adjacentPosts.prev.slug)"
                        class="group text-left"
                    >
                        <div class="text-xs text-ink-subtle mb-1">older</div>
                        <div class="text-sm text-ink-text group-hover:text-ink-mint transition-colors truncate">
                            {{ adjacentPosts.prev.title }}
                        </div>
                    </router-link>
                    <div v-else></div>

                    <router-link
                        v-if="adjacentPosts.next"
                        :to="postPath(adjacentPosts.next.slug)"
                        class="group text-left sm:text-right"
                    >
                        <div class="text-xs text-ink-subtle mb-1">newer</div>
                        <div class="text-sm text-ink-text group-hover:text-ink-mint transition-colors truncate">
                            {{ adjacentPosts.next.title }}
                        </div>
                    </router-link>
                    <div v-else></div>
                </nav>

                <section v-if="relatedPosts.length" class="mt-12">
                    <h2 class="text-ink-text font-medium mb-1">related</h2>
                    <div class="divide-y divide-ink-surface/30">
                        <router-link
                            v-for="post in relatedPosts"
                            :key="post.slug"
                            :to="postPath(post.slug)"
                            class="group w-full text-left py-3 block"
                        >
                            <div class="flex items-baseline justify-between gap-4">
                                <span class="text-sm text-ink-text group-hover:text-ink-mint transition-colors truncate">{{ post.title }}</span>
                                <time :datetime="post.date" class="text-xs text-ink-subtle flex-shrink-0">{{ formatDate(post.date) }}</time>
                            </div>
                        </router-link>
                    </div>
                </section>

                <router-link :to="{ name: 'Blog', params: { slug: undefined }, query: listQuery }" class="mt-12 inline-block text-sm text-ink-subtle hover:text-ink-mint transition-colors">
                    ← writing
                </router-link>
            </main>

            <main v-else-if="view === 'missing'" key="missing" class="mt-12 post-detail-enter">
                <h1 class="text-2xl md:text-3xl font-medium tracking-tight text-ink-text">no such post</h1>
                <p class="mt-3 text-sm text-ink-subtle">
                    nothing is published at <code class="bg-ink-surface/50 px-1.5 py-0.5">/blog/{{ missingSlug }}</code>.
                    it may have been renamed.
                </p>
                <router-link :to="{ name: 'Blog', params: { slug: undefined } }" class="mt-8 inline-block text-sm text-ink-subtle hover:text-ink-mint transition-colors">
                    ← writing
                </router-link>
            </main>

            <SiteFooter />
        </div>
    </div>
</template>

<style scoped>
.copy-toast {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 9998;
    border: 1px solid rgb(var(--color-surface));
    background: rgb(var(--color-base));
    color: rgb(var(--color-text));
    padding: 0.45rem 0.7rem;
    font-size: 0.75rem;
    animation: toast-in 0.15s ease both;
}

@keyframes toast-in {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
}

.post-detail-enter {
    animation: detail-in 0.22s ease both;
}

@keyframes detail-in {
    from { opacity: 0; }
    to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
    .post-detail-enter,
    .copy-toast {
        animation: none;
    }
}

.blog-search {
    width: 100%;
    background: transparent;
    border: none;
    border-bottom: 1px solid rgb(var(--color-surface) / 0.6);
    padding: 0.5rem 0.1rem;
    color: rgb(var(--color-text));
    font: inherit;
    outline: none;
    transition: border-color 0.15s ease;
}

.blog-search::placeholder {
    color: rgb(var(--color-subtle) / 0.7);
}

.blog-search:focus {
    border-bottom-color: rgb(var(--color-mint) / 0.6);
}

.blog-search::-webkit-search-cancel-button {
    -webkit-appearance: none;
}

.prose-blog {
    font-size: 1rem;
    line-height: 1.75;
    color: rgb(var(--color-text));
}

.prose-blog :deep(p) { margin: 1rem 0; }

.prose-blog :deep(a) {
    color: rgb(var(--color-text));
    text-decoration: underline;
    text-decoration-color: rgb(var(--color-subtle) / 0.4);
    text-underline-offset: 2px;
    transition: color 0.12s ease, text-decoration-color 0.12s ease;
}
.prose-blog :deep(a:hover) {
    color: rgb(var(--color-mint));
    text-decoration-color: rgb(var(--color-mint));
}

.prose-blog :deep(ul) { margin: 1rem 0; padding-left: 1.4rem; list-style: disc; }
.prose-blog :deep(ol) { margin: 1rem 0; padding-left: 1.4rem; list-style: decimal; }
.prose-blog :deep(li) { margin: 0.4rem 0; }
.prose-blog :deep(li)::marker { color: rgb(var(--color-subtle)); }

.prose-blog :deep(pre) {
    font-size: 0.8125rem;
    line-height: 1.65;
    border: 1px solid rgb(var(--color-surface));
    margin: 1.5rem 0;
}
.prose-blog :deep(code:not(pre code)) {
    font-size: 0.875em;
}

.prose-blog :deep(h2),
.prose-blog :deep(h3) {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    scroll-margin-top: 1.5rem;
    color: rgb(var(--color-text));
}

.prose-blog :deep(h2) {
    font-size: 1.35rem;
    font-weight: 600;
    margin: 2.25rem 0 0.75rem;
}

.prose-blog :deep(h3) {
    font-size: 1.1rem;
    font-weight: 600;
    margin: 1.75rem 0 0.5rem;
}

.prose-blog :deep(.heading-anchor) {
    opacity: 0;
    font-size: 0.85em;
    color: rgb(var(--color-subtle));
    text-decoration: none;
    transition: opacity 0.12s ease, color 0.12s ease;
}

.prose-blog :deep(h2:hover .heading-anchor),
.prose-blog :deep(h3:hover .heading-anchor),
.prose-blog :deep(.heading-anchor:focus-visible) { opacity: 1; }

.prose-blog :deep(.heading-anchor:hover) { color: rgb(var(--color-mint)); }

.prose-blog :deep(blockquote) {
    border-left: 2px solid rgb(var(--color-mint) / 0.6);
    padding-left: 1rem;
    color: rgb(var(--color-subtle));
    margin: 1.25rem 0;
    font-style: italic;
}

.prose-blog :deep(hr) {
    border: none;
    border-top: 1px solid rgb(var(--color-surface));
    margin: 2rem 0;
}

.prose-blog :deep(img) { max-width: 100%; height: auto; }
.prose-blog :deep(table) { width: 100%; font-size: 0.875rem; }
</style>
