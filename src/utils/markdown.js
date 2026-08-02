import { Marked } from "marked";

const slugify = (text) => {
    return text
        .replace(/<[^>]+>/g, "")
        .toLowerCase()
        .replace(/[^\w\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .trim();
};

const escapeAttribute = (text) => text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// marked hands back escaped html, so an apostrophe arrives as &#39;. anything
// reading a heading as plain text — the id, the toc, the aria-label — wants the
// character back, otherwise it gets escaped a second time and shows up raw.
const decodeEntities = (text) => text
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

// Everything rendered here ends up inside v-html, so anything that reaches the
// page as literal text has to be escaped on the way out. Code is the only place
// where the source is meant to be shown rather than interpreted.
const escapeHtml = (text) => String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const isExternal = (href) => /^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("mailto:");

let codeBlockCounter = 0;
let headings = [];

const marked = new Marked({
    renderer: {
        heading({ tokens, depth }) {
            const text = this.parser.parseInline(tokens);
            const plainText = decodeEntities(text.replace(/<[^>]+>/g, "")).trim();
            const id = slugify(plainText);
            headings.push({ depth, id, text: plainText });
            const classes = {
                1: "text-2xl font-semibold text-ink-text mt-8 mb-4",
                2: "text-xl font-semibold text-ink-text mt-8 mb-4",
                3: "text-lg font-medium text-ink-text mt-6 mb-3",
            };
            return `<h${depth} id="${id}" data-heading-text="${escapeAttribute(plainText)}" class="${classes[depth] || ""}">${text}<a href="#${id}" class="heading-anchor no-external" aria-label="Link to ${escapeAttribute(plainText)}">#</a></h${depth}>`;
        },
        paragraph({ tokens }) {
            const text = this.parser.parseInline(tokens);
            return `<p class="text-ink-text leading-relaxed mb-4">${text}</p>`;
        },
        link({ href, tokens }) {
            const text = this.parser.parseInline(tokens);
            // A new tab is for leaving the site. An anchor on this page or a link
            // to another page of it should stay where the reader already is.
            const away = isExternal(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
            return `<a href="${escapeAttribute(href)}"${away} class="text-ink-text underline decoration-ink-subtle/40 underline-offset-2 hover:text-ink-mint hover:decoration-ink-mint transition-colors">${text}</a>`;
        },
        image({ href, text }) {
            return `<img src="${escapeAttribute(href)}" alt="${escapeAttribute(text || "")}" loading="lazy" decoding="async" class="border border-ink-surface my-4 max-w-full h-auto">`;
        },
        code({ text, lang }) {
            const id = `code-block-${codeBlockCounter++}`;
            const languageClass = lang ? `language-${lang.toLowerCase().replace(/[^a-z0-9-]/g, "")}` : "";
            const escaped = escapeHtml(text);
            return `<div class="relative group">
                <button data-copy-target="${id}" class="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-xs text-ink-subtle hover:text-ink-mint px-2 py-1 bg-ink-crust border border-ink-surface cursor-pointer z-10">copy</button>
                <pre class="bg-ink-surface/40 border border-ink-surface p-4 overflow-x-auto my-4"><code id="${id}" class="${languageClass}">${escaped}</code></pre>
            </div>`;
        },
        codespan({ text }) {
            return `<code class="bg-ink-surface/50 px-1.5 py-0.5 text-ink-text text-[0.9em]">${escapeHtml(text)}</code>`;
        },
        blockquote({ tokens }) {
            const body = this.parser.parse(tokens);
            return `<blockquote class="border-l-2 border-ink-mint/60 pl-4 my-4 text-ink-subtle italic">${body}</blockquote>`;
        },
        list({ items, ordered }) {
            const tag = ordered ? "ol" : "ul";
            const listClass = ordered ? "list-decimal" : "list-disc";
            const inner = items.map(item => {
                const text = this.parser.parse(item.tokens);
                return `<li class="ml-6 ${listClass} text-ink-text mb-1">${text}</li>`;
            }).join("");
            return `<${tag} class="my-4">${inner}</${tag}>`;
        },
        table({ header, rows }) {
            let html = '<table class="w-full my-4 text-sm border-collapse"><thead><tr>';
            header.forEach(cell => {
                const text = this.parser.parseInline(cell.tokens);
                html += `<th class="border border-ink-surface px-3 py-2 text-left text-ink-text font-medium bg-ink-surface/30">${text}</th>`;
            });
            html += '</tr></thead><tbody>';
            rows.forEach(row => {
                html += '<tr>';
                row.forEach(cell => {
                    const text = this.parser.parseInline(cell.tokens);
                    html += `<td class="border border-ink-surface px-3 py-2 text-ink-text">${text}</td>`;
                });
                html += '</tr>';
            });
            html += '</tbody></table>';
            return html;
        },
        hr() {
            return '<hr class="border-ink-surface my-6">';
        },
        strong({ tokens }) {
            const text = this.parser.parseInline(tokens);
            return `<strong class="text-ink-text font-semibold">${text}</strong>`;
        },
        em({ tokens }) {
            const text = this.parser.parseInline(tokens);
            return `<em class="italic">${text}</em>`;
        },
    },
});

export const renderMarkdown = (content) => renderPost(content).html;

// The table of contents used to be scraped back out of the finished html with a
// regex, which meant every change to the heading markup could quietly break it.
// The renderer already knows every heading it wrote, so it hands them over.
export const renderPost = (content) => {
    codeBlockCounter = 0;
    headings = [];
    const html = marked.parse(content);
    return { html, headings };
};
