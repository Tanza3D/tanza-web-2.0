// var PortfolioItems;


import {D2} from "../utils/d2";
import {marked} from "marked";
import Autoplay from "embla-carousel-autoplay";
import {ChevronLeft, ChevronRight} from "lucide";
import {HasTransparency} from "../utils/image";
import {getSections, removeSection, setSections} from "../utils/urlQuery";
import {PortfolioPopup} from "../ui/portfolio-popup";


// shows which layout each row uses, debug only
var debugLayouts = false;

var grabbed = [];

function GetRatio(item) {
    var aspect_ = item.Ratio.split(":");
    return aspect_[0] / aspect_[1];
}

function GetNextItem(type = "", notType = "", maxAspect = null, aspectWay = "max", rec = false) {

    var not = notType.split(",");
    for (var item of PortfolioItems) {
        if (item.Type != type && type !== "") continue;
        if (not.includes(item.Type)) continue;
        if (grabbed.includes(item)) continue;

        if (maxAspect != null) {
            var aspect = GetRatio(item);
            if (aspect > maxAspect && aspectWay === "max") continue;
            if (aspect < maxAspect && aspectWay === "min") continue;
            if (aspect !== maxAspect && aspectWay === "exact") continue;
            // maxAspect is [min, max] here
            if (aspectWay === "between") {
                if (aspect < maxAspect[0] || aspect > maxAspect[1]) continue;
            }
        }

        grabbed.push(item);
        return item;
    }

    if (rec) {
        if (notType === "") return null;
        return GetNextItem("", "", maxAspect, aspectWay, true);
    }
    return GetNextItem("", "cover", maxAspect, aspectWay, true);
}

// plain paragraph text from the markdown, skips headings and images
function GetExcerpt(content) {
    var doc = new DOMParser().parseFromString(marked.parse(content), "text/html");
    var parts = [];

    for (var p of doc.querySelectorAll("p")) {
        var text = p.textContent.trim();
        if (text === "") continue;
        parts.push(text);
    }

    return parts.join(" ");
}

// puts items back if a layout couldn't be filled
function TakeItems(items) {
    if (!items.includes(null)) return items;

    for (var item of items) {
        if (item === null) continue;
        grabbed.splice(grabbed.indexOf(item), 1);
    }
    return null;
}

var animation_delay = 0.3;

// empty gif, lazy images stay hidden until loaded anyway
var emptyImage = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

// transparent covers get a blurred copy of themselves behind them so the page doesn't show through
function AddBackdropIfTransparent(image) {
    // still the placeholder
    if (image.getAttribute("src") !== image.getAttribute("data-src")) return;
    if (image.parentElement.classList.contains("has-backdrop")) return;
    if (!HasTransparency(image)) return;

    var backdrop = D2.Image("transparent-backdrop", image.getAttribute("src"));
    backdrop.draggable = false;
    image.before(backdrop);
    image.parentElement.classList.add("has-backdrop");
}

// shrinks images that don't match the tile shape, ones that do just fill it
function FitLetterbox(image) {
    if (image.getAttribute("src") === emptyImage) return;

    var slide = image.parentElement;

    // some svgs have no size, just let those fill
    if (!image.naturalWidth || !image.naturalHeight) {
        slide.classList.add("letterbox-fit");
        return;
    }

    var imageRatio = image.naturalWidth / image.naturalHeight;
    var slideRatio = slide.clientWidth / slide.clientHeight;

    if (Math.abs(imageRatio - slideRatio) / slideRatio < 0.03) {
        slide.classList.add("letterbox-fit");
        return;
    }

    if (HasTransparency(image)) {
        slide.classList.add("letterbox-transparent");
    }

    // as a % of the slide width, so it keeps working when the tile resizes
    var maxWidth = 86;
    var maxHeight = 80;
    var width = Math.min(maxWidth, maxHeight * imageRatio / slideRatio);

    image.style.width = width + "%";
    image.style.aspectRatio = imageRatio;
}

// first slide keeps the tile's shape, the rest get letterboxed so nothing crops
function CreateCarousel(coverUrl, placeholder, slides) {
    var autoplay = Autoplay({
        delay: 1800,
        playOnInit: false,
        stopOnInteraction: false
    });

    var carousel = D2.Carousel("image-carousel", {loop: true}, [autoplay], () => {
        D2.Div("", () => {
            var cover = D2.LazyImage("", coverUrl, placeholder);
            cover.addEventListener("load", () => {
                AddBackdropIfTransparent(cover);
            });
        });

        for (var x = 1; x < slides.length; x++) {
            D2.Div("letterbox", () => {
                D2.LazyImage("letterbox-backdrop", slides[x], emptyImage);
                var image = D2.LazyImage("letterbox-image", slides[x], emptyImage);
                image.addEventListener("load", () => {
                    FitLetterbox(image);
                });
            });
        }
    });

    D2.Div("carousel-arrows", () => {
        var prev = D2.BaseButton("", "carousel-arrow", () => {
            D2.LucideSvg(ChevronLeft);
        });
        var next = D2.BaseButton("", "carousel-arrow", () => {
            D2.LucideSvg(ChevronRight);
        });

        // buttons live inside the tile link, don't let them open it
        prev.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            carousel.embla.scrollPrev();
            // restart the countdown so it doesn't skip again right after
            autoplay.reset();
        });
        next.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            carousel.embla.scrollNext();
            autoplay.reset();
        });
    });

    // otherwise the browser picks up the image instead of dragging the carousel
    for (var img of carousel.querySelectorAll("img")) {
        img.draggable = false;
    }

    return carousel;
}


function CreateImage(item) {
    var href = `/portfolio/${item.Key}`;
    if (item.ID === -1) {
        href = `${item.Link}`;
    }

    var url = item["Images"][0];
    if (!url.startsWith("http")) {
        url = item.Slides[0];
    }

    const [w, h] = item.Ratio.split(":");
    var ratio = item.Ratio.replace(":", " / ");

    var placeholder = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'%3E%3C/svg%3E`;
    var slides = item.Slides || [];
    var carousel = null;

    var container = D2.DivLink(href, "image-container", () => {
        if (slides.length > 1) {
            carousel = CreateCarousel(url, placeholder, slides);
        } else {
            var img = D2.LazyImage("", url, placeholder);
            img.style.setProperty("--ratio", ratio);
            img.addEventListener("load", () => {
                AddBackdropIfTransparent(img);
            });
        }

        D2.Div("imgoverlay", () => {
            D2.Text("h1", item['Type']);
            D2.Text("p", item['Name']);
        });
    });

    // only autoplay for real mouse hovers, touch just swipes
    if (carousel !== null) {
        // same for the tile link
        container.draggable = false;

        container.addEventListener("pointerenter", (e) => {
            if (e.pointerType !== "mouse") return;
            carousel.embla.plugins().autoplay.play();
        });
        container.addEventListener("pointerleave", () => {
            carousel.embla.plugins().autoplay.stop();
        });
    }

    container.style.animationDelay = animation_delay + "s";
    container.style.setProperty("--ratio", ratio);

    if (animation_delay < 0.7) {
        animation_delay += 0.05;
    }

    if (item.ID === -1) {
        container.setAttribute("target", "_blank");
    } else {
        container.addEventListener("click", (e) => {
            // let ctrl/middle click open it in a new tab like a normal link
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            OpenItem(item);
        });
    }
    return container;
}

// stops rows getting huge when they end up with only a couple of tall-ish items
// rowRatio is the row's overall width/height, extra is any fixed width like a side panel
function CapRow(el, rowRatio, extra = 0) {
    el.classList.add("capped-row");
    el.style.setProperty("--row-ratio", rowRatio);
    el.style.setProperty("--row-extra", extra + "px");
}

// big image with two stacked beside it, sized so nothing crops
var stackFlip = false;

function StackLayout(lead, stackItems) {
    var stackSum = 0;
    for (var item of stackItems) {
        stackSum += 1 / GetRatio(item);
    }

    var className = "";
    if (stackFlip) {
        className = "inverse";
    }
    stackFlip = !stackFlip;

    var container = D2.Custom("layout-stack", className, () => {
        CreateImage(lead);
        D2.Div("stack", () => {
            for (var item of stackItems) {
                CreateImage(item);
            }
        });
    });
    container.style.setProperty("--lead", GetRatio(lead));
    container.style.setProperty("--stack", stackSum);
    CapRow(container, GetRatio(lead) + 1 / stackSum);
    return container;
}

function RowLayout(tag, items) {
    var rowRatio = 0;
    for (var item of items) {
        rowRatio += GetRatio(item);
    }

    var row = D2.Custom(tag, "", () => {
        for (var item of items) {
            CreateImage(item);
        }
    });
    CapRow(row, rowRatio);
    return row;
}


var layouts = {
    "BigCover": () => {
        var items = TakeItems([GetNextItem("", "cover", 2.9, "min")]);
        if (items === null) return null;
        return RowLayout("layout-bigcover", items);
    },
    "BigCoverAny": () => {
        var items = TakeItems([GetNextItem("", "cover,website", 1.6, "min")]);
        if (items === null) return null;
        return RowLayout("layout-bigcoverany", items);
    },
    "SideBySide": () => {
        var items = TakeItems([
            GetNextItem("", "cover,website", 2), // really want branding!
            GetNextItem("", "cover,website", 2)
        ]);
        if (items === null) return null;
        return RowLayout("layout-sidebyside", items);
    },
    "SideBySideBanner": () => {
        var items = TakeItems([
            GetNextItem("", "cover,website", 2, "min"),
            GetNextItem("", "cover,website", 2, "min")
        ]);
        if (items === null) return null;
        return RowLayout("layout-sidebyside", items);
    },
    "SideBySideWebsite": () => {
        var items = TakeItems([
            GetNextItem("website", "", 3, "max"),
            GetNextItem("website", "", 3, "max")
        ]);
        if (items === null) return null;
        return RowLayout("layout-sidebyside", items);
    },
    "SideBySideThree": () => {
        var items = TakeItems([
            GetNextItem("", "cover,website", 2),
            GetNextItem("", "cover,website", 2),
            GetNextItem("", "cover,website", 2)
        ]);
        if (items === null) return null;
        return RowLayout("layout-sidebyside", items);
    },
    "AlbumRow": () => {
        var items = TakeItems([
            GetNextItem("cover"),
            GetNextItem("cover"),
            GetNextItem("branding", "", 1, "exact"),
            GetNextItem("cover"),
            GetNextItem("cover")
        ]);
        if (items === null) return null;
        return RowLayout("layout-albumrow", items);
    },
    "BrandingArea": () => {
        var items = TakeItems([
            GetNextItem("branding", "", 2, "max"),
            GetNextItem("branding", "", 2, "max"),
            GetNextItem("branding", "", 2, "max"),
            GetNextItem("branding", "", 2, "max"),
            GetNextItem("branding", "", 2, "max")
        ]);
        if (items === null) return null;

        return D2.Custom("layout-brandingarea", "", () => {
            D2.Div("top", () => {
                CreateImage(items[0]);
                CreateImage(items[1]);
            });
            D2.Div("bottom", () => {
                CreateImage(items[2]);
                CreateImage(items[3]);
                CreateImage(items[4]);
            });
        });
    },
    "FeatureStack": () => {
        var items = TakeItems([
            GetNextItem("branding", "", 2.2, "max"),
            GetNextItem("branding", "", 2.2, "max"),
            GetNextItem("branding", "", 2.2, "max")
        ]);
        if (items === null) return null;
        return StackLayout(items[0], [items[1], items[2]]);
    },
    "BannerStack": () => {
        var items = TakeItems([
            GetNextItem("cover"),
            GetNextItem("branding", "", 2.9, "min"),
            GetNextItem("branding", "", 2.9, "min")
        ]);
        if (items === null) return null;
        return StackLayout(items[0], [items[1], items[2]]);
    },
    "CoverWall": () => {
        var items = TakeItems([
            GetNextItem("cover"),
            GetNextItem("cover"),
            GetNextItem("branding", "", [1.3, 2], "between"),
            GetNextItem("cover"),
            GetNextItem("cover")
        ]);
        if (items === null) return null;

        // keep the wide one off the edges
        var wide = items.splice(2, 1)[0];
        items.splice(1 + Math.floor(Math.random() * 3), 0, wide);
        return RowLayout("layout-sidebyside", items);
    },
    "WebsiteFeature": () => {
        var items = TakeItems([
            GetNextItem("website", "", 1.2, "min"),
            GetNextItem("cover"),
            GetNextItem("cover")
        ]);
        if (items === null) return null;
        return StackLayout(items[0], [items[1], items[2]]);
    },
    "TallPair": () => {
        var items = TakeItems([
            GetNextItem("", "cover", 0.9, "max"),
            GetNextItem("branding", "", 2.2, "max"),
            GetNextItem("branding", "", 2.2, "max")
        ]);
        if (items === null) return null;
        return StackLayout(items[0], [items[1], items[2]]);
    },
    "Spotlight": () => {
        var items = TakeItems([GetNextItem("", "cover", [1.3, 2.2], "between")]);
        if (items === null) return null;
        var item = items[0];

        var date = new Date(item.Date.replace(" ", "T"));

        var row = D2.Custom("layout-spotlight", "", () => {
            CreateImage(item);
            D2.Div("spotlight-info", () => {
                D2.Text("p", item.Type, "spotlight-type");
                D2.Text("h2", item.Name, "spotlight-name");
                D2.Text("p", date.toLocaleString("en", {
                    month: "long",
                    year: "numeric"
                }), "spotlight-date");
                var excerpt = "";
                if (item.Content) {
                    excerpt = GetExcerpt(item.Content);
                }
                if (excerpt !== "") {
                    D2.Text("p", excerpt, "spotlight-content");
                }
            });
        });

        // info panel is 300px + the gap
        CapRow(row, GetRatio(item), 320);
        return row;
    },
    "SingleAny": () => {
        var items = TakeItems([
            GetNextItem("", "cover"),
            GetNextItem("", "cover"),
            GetNextItem("cover"),
            GetNextItem("cover")
        ]);
        if (items === null) return null;

        return D2.Custom("layout-singleany", "", () => {
            CreateImage(items[0]);
            CreateImage(items[1]);
            D2.Div("covers", () => {
                CreateImage(items[2]);
                CreateImage(items[3]);
            });
        });
    }
}

var layoutOrder = [
    "BigCoverAny",
    "SideBySideThree",
    "FeatureStack",
    "BrandingArea",
    "SideBySideBanner",
    "WebsiteFeature",
    "SideBySideThree",
    "BannerStack",
    "AlbumRow",
    "Spotlight",
    "SideBySideWebsite",
    "SideBySideBanner",
    "BigCover",
    "FeatureStack",
    "SideBySide",
    "WebsiteFeature",
    "CoverWall",
    "TallPair",
    "SideBySideBanner",
    "BannerStack",
    "SideBySideWebsite",
    "BrandingArea",
    "Spotlight",
    "BigCover",
    "FeatureStack",
    "AlbumRow",
    "SideBySideThree",
    "WebsiteFeature",
    "BigCover",
    "BannerStack",
    "CoverWall",
    "SideBySide",
    "Spotlight",
    "FeatureStack",
    "BrandingArea",
    "BannerStack",
    "BigCover"
];

var grid = document.getElementById("portfolio-grid");

function AppendLayout(el, name) {
    if (debugLayouts) {
        el.classList.add("layout-debugged");
        el.appendChild(D2.Text("p", name, "layout-debug"));
    }

    grid.appendChild(el);
}

function AddLayout(name) {
    var el = layouts[name]();
    if (el === null) return false;

    AppendLayout(el, name);
    return true;
}

// packs whatever didn't fit a layout into justified rows instead of one huge row each
var leftoverRowRatio = 3;

function AddLeftovers() {
    var row = [];
    var rowRatio = 0;
    var item = GetNextItem();

    while (item !== null) {
        row.push(item);
        rowRatio += GetRatio(item);

        if (rowRatio >= leftoverRowRatio) {
            AppendLayout(RowLayout("layout-sidebyside", row), "Leftovers");
            row = [];
            rowRatio = 0;
        }

        item = GetNextItem();
    }

    if (row.length > 0) {
        AppendLayout(RowLayout("layout-sidebyside", row), "Leftovers");
    }
}

var layout = "";
window.addEventListener("resize", () => {
    load();
})

var layout = "grid"; // Initialize layout

function selectLayout(l, cui = false) {
    layout = l;
    console.log("Layout selected:", layout);
}

let manualLayout = false;
var lastLayout = "";

// Function to auto-select layout based on screen size
function load() {
    if (!manualLayout) {
        if (window.innerWidth < 900) {
            selectLayout("list-simple", true);
        } else {
            selectLayout("grid", true);
        }
    }

    if (layout === lastLayout) {
        console.log(layout, "is", lastLayout);
        return;
    }
    console.log("Layout changed to:", layout);

    grid.classList.add("hide");
    setTimeout(() => {
        grid.innerHTML = "";
        grabbed = [];
        stackFlip = false;
        try {
            switch (layout) {
                case "grid":
                    // cycle the order until a full pass places nothing
                    var misses = 0;
                    var index = 0;
                    while (misses < layoutOrder.length) {
                        var name = layoutOrder[index % layoutOrder.length];
                        index++;

                        if (AddLayout(name)) {
                            misses = 0;
                        } else {
                            misses++;
                        }
                    }
                    AddLeftovers();
                    break;
                case "list-simple":
                    while (AddLayout("SingleAny")) {
                    }
                    AddLeftovers();
                    break;
                case "list-advanced":
                    while (AddLayout("Spotlight")) {
                    }
                    AddLeftovers();
                    break;
            }
        } catch (e) {
            grid.classList.remove("hide");
            console.log(e);
        }

        // index.js might not have made the loader yet, it picks up .lazy on its own when it does
        if (window.loader) {
            window.loader.update();
        }
        grid.classList.remove("hide");
    }, 1)

    lastLayout = layout;
}

load();

// =============================================
// popup + /portfolio/{key}
// =============================================

var popup = null;
var pageTitle = document.title;

function FindItem(key) {
    for (var item of PortfolioItems) {
        if (item.Key === key) return item;
    }
    // hidden items can still be linked to directly
    if (PortfolioOpen !== null && PortfolioOpen.Key === key) {
        return PortfolioOpen;
    }
    return null;
}

function OpenItem(item, updateSection = true) {
    if (popup !== null) {
        popup.Remove();
    }

    if (updateSection) {
        setSections("/portfolio/{key}", {"key": item.Key});
    }
    document.title = item.Name;

    popup = new PortfolioPopup(item);
    popup.onclose = () => {
        popup = null;
        document.title = pageTitle;
        removeSection("/portfolio/{key}", "key");
    };
}

function CheckHistory() {
    var sections = getSections("/portfolio/{key}");
    var key = null;
    if (sections !== null && sections.key) {
        key = decodeURIComponent(sections.key);
    }

    if (key === null) {
        if (popup !== null) {
            popup.Remove();
            popup = null;
            document.title = pageTitle;
        }
        return;
    }

    if (popup !== null && popup.item.Key === key) return;

    var item = FindItem(key);
    if (item === null) return;
    OpenItem(item, false);
}

window.addEventListener("popstate", CheckHistory);

if (PortfolioOpen !== null) {
    OpenItem(PortfolioOpen, false);
}
