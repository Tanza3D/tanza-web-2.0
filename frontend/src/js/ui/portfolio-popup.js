import "../../css/ui/portfolio-popup.css";
import {marked} from "marked";
import {D2} from "../utils/d2";
import {Overlay} from "./overlay";
import {SanitizeHTML} from "../utils/sanitize";
import {HasTransparency, ImageUrl} from "../utils/image";

// images down the left, info on the right. stacks on mobile
export class PortfolioPopup {
    item;
    overlay;
    // only called when the user closes it, not when Remove() is used
    onclose = () => {};
    silent = false;
    closed = false;

    constructor(item) {
        this.item = item;
        this.Build();

        this.keyListener = (e) => {
            if (e.key === "Escape") {
                this.Close();
            }
        };
        document.addEventListener("keydown", this.keyListener);
    }

    Build() {
        const item = this.item;

        let images;
        const popup = D2.Div("portfolio-popup", () => {
            images = D2.Div("pp-images", () => {
                for (const name of item.Images) {
                    this.Image(name);
                }
            });

            D2.Div("pp-sidebar", () => {
                this.Head();
                this.Info();
            });
        });

        // the images float on the backdrop, so clicking the gaps around them counts as clicking off
        images.addEventListener("click", (e) => {
            if (e.target === images) {
                this.Close();
            }
        });

        this.overlay = new Overlay(popup);
        this.overlay.overlay.classList.add("portfolio-overlay", "portfolio-overlay-open");
        this.overlay.onremove = () => {
            this.Removed();
        };
    }

    Head() {
        const item = this.item;
        D2.Div("pp-head", () => {
            D2.Div("pp-title", () => {
                D2.Text("p", item.Type, "pp-type");
                D2.Text("h2", item.Name, "pp-name");
                D2.Text("p", this.FormatDate(item.Date), "pp-date");
            });

            const close = D2.IconoirButton("xmark", "", "pp-close");
            close.setAttribute("aria-label", "Close");
            close.addEventListener("click", () => {
                this.Close();
            });
        });
    }

    Info() {
        const item = this.item;
        D2.Div("pp-info", () => {
            if (item.Content) {
                D2.HtmlText("div", SanitizeHTML(marked.parse(item.Content)), "pp-description markdown-content");
            }
            if (item.Link) {
                const link = D2.DivLink(item.Link, "button icon-button glyph-button pp-link", () => {
                    D2.BaseIcon("iconoir-open-new-window");
                    D2.Text("p", "Visit");
                });
                link.target = "_blank";
                link.rel = "noopener";
            }
        });
    }

    Image(name) {
        const url = ImageUrl(this.item, name);
        let caption = "";
        if (this.item.Captions && this.item.Captions[name]) {
            caption = this.item.Captions[name];
        }

        D2.Custom("figure", "pp-image", () => {
            const frame = D2.Div("pp-frame", () => {
                D2.CustomPlus("img", "pp-backdrop", {loading: "lazy", alt: "", src: url});
                const img = D2.CustomPlus("img", "pp-picture", {loading: "lazy", src: url});
                img.alt = caption || this.item.Name;

                img.addEventListener("load", () => {
                    // svgs without a size just keep the default shape
                    if (img.naturalWidth && img.naturalHeight) {
                        frame.style.setProperty("--ratio", img.naturalWidth + " / " + img.naturalHeight);
                    }
                    // blurred copy behind a logo looks awful
                    if (HasTransparency(img)) {
                        frame.classList.add("transparent");
                    }
                    frame.classList.add("loaded");
                });
            });

            if (caption !== "") {
                D2.Text("figcaption", caption);
            }
        });
    }

    FormatDate(date) {
        if (!date) {
            return "";
        }
        return new Date(date.replace(" ", "T")).toLocaleString("en", {
            month: "long",
            year: "numeric"
        });
    }

    // user closed it
    Close() {
        this.overlay.remove();
    }

    // closed from code (back button etc), doesn't fire onclose
    Remove() {
        this.silent = true;
        this.overlay.remove();
    }

    Removed() {
        // clicking off again during the fade lands here twice
        if (this.closed) {
            return;
        }
        this.closed = true;

        document.removeEventListener("keydown", this.keyListener);
        // lets the page scroll again straight away instead of after the fade
        this.overlay.overlay.classList.remove("portfolio-overlay-open");
        if (!this.silent) {
            this.onclose();
        }
    }
}
