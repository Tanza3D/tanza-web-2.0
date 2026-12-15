import DOMPurify from 'dompurify';

// iframes only get through from these
const EMBED_HOSTS = [
    "www.youtube-nocookie.com",
    "www.youtube.com",
    "youtube.com",
    "player.vimeo.com"
];

function IsAllowedEmbed(src) {
    try {
        return EMBED_HOSTS.includes(new URL(src).hostname);
    } catch (e) {
        return false;
    }
}

export function SanitizeHTML(html) {
    DOMPurify.addHook('uponSanitizeElement', (node, data) => {
        if(!(data.tagName in data.allowedTags)) {
            console.log(data.tagName + " removed")
        }
    });

    DOMPurify.addHook('uponSanitizeElement', (node, data) => {
        if (data.tagName !== "iframe") return;
        if (!IsAllowedEmbed(node.getAttribute("src"))) {
            console.log("iframe from " + node.getAttribute("src") + " removed");
            node.parentNode.removeChild(node);
        }
    });

    const sanitizedHtml = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
            'font', 'b', 'i', 'em', 'strong', 'u', 'span', 'div', 'p', 'code', 'pre',
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'hr', 'del', 'ul', 'li', 'ol', 'blockquote',
            'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'sup', 'sub', 'dl', 'dt', 'dd', 'kbd',
            'iframe'
        ],
        ALLOWED_ATTR: [
            'color', 'href', 'target', 'title', 'src', 'alt', 'width', 'height',
            'border', 'colspan', 'rowspan', 'class', 'style',
            'allow', 'allowfullscreen', 'frameborder', 'referrerpolicy'
        ],

        // the regex below gets applied to every attribute that isn't listed here, not just href/src
        ADD_URI_SAFE_ATTR: [
            'color', 'target', 'width', 'height', 'border', 'colspan', 'rowspan',
            'allow', 'allowfullscreen', 'frameborder', 'referrerpolicy'
        ],

        ALLOWED_URI_REGEXP: /^https?:/,
    });

    DOMPurify.removeAllHooks();

    return sanitizedHtml;
}
