import sanitizeHtml from "sanitize-html";

// Rich text from the admin editor (react-quill). Only formatting tags and
// safe attributes survive; scripts, event handlers, iframes and javascript:
// links are removed. Used when saving and again when rendering, so content
// saved before this filter existed is cleaned too.
const RICH_TEXT_OPTIONS = {
  allowedTags: [
    "p", "br", "hr", "span", "div",
    "strong", "b", "em", "i", "u", "s", "sub", "sup", "mark", "small",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "blockquote", "pre", "code",
    "a", "img",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
    "*": ["class", "style"],
  },
  allowedClasses: {
    "*": [/^ql-[a-z0-9-]+$/],
  },
  allowedStyles: {
    "*": {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
      "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
      "text-align": [/^(left|right|center|justify)$/],
      "font-weight": [/^(bold|normal|[1-9]00)$/],
      "font-style": [/^(italic|normal)$/],
      "text-decoration": [/^(underline|line-through|none)$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
  transformTags: {
    // Links open safely and do not pass ranking or the opener to other sites.
    a: (tagName, attribs) => {
      const href = attribs.href || "";
      const external = /^https?:\/\//i.test(href);
      return {
        tagName,
        attribs: {
          ...attribs,
          ...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {}),
        },
      };
    },
    img: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: "lazy", alt: attribs.alt || "" },
    }),
  },
};

export function sanitizeRichText(html) {
  if (html == null) return null;
  const clean = sanitizeHtml(String(html), RICH_TEXT_OPTIONS).trim();
  // An editor left empty still produces "<p><br></p>".
  const text = clean.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return text || /<img\b/i.test(clean) ? clean : null;
}

// Plain text: strips every tag. For names, notes and other one-line fields.
export function stripHtml(value) {
  return sanitizeHtml(String(value ?? ""), { allowedTags: [], allowedAttributes: {} });
}

// Trim, drop control characters and cap the length of free-text input.
export function cleanText(value, max = 255) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}
