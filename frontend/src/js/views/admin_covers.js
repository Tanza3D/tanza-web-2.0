import '../../css/views/portfolio_admin.css'
import {D2} from "../utils/d2";
import {PushToast} from "../ui/toasts";
import {GetCovers, SetCoverHidden} from "../utils/portfolio_admin";

class CoversAdmin {
    covers = [];

    constructor(outer) {
        this.outer = outer;
        this.Build();
        this.Load();
    }

    Build() {
        const root = D2.Div("pa-root", () => {
            D2.Div("pa-toolbar", () => {
                D2.Text("p", "Click a cover to hide or show it on the portfolio.", "pa-hint");
                this.count = D2.Text("p", "", "pa-count-text");
            });

            this.grid = D2.Div("ca-grid");

            this.empty = D2.Div("pa-empty hidden", () => {
                D2.BaseIcon("iconoir-media-image");
                D2.Text("p", "Couldn't find any covers.");
            });
        });

        this.outer.appendChild(root);
    }

    async Load() {
        try {
            this.covers = await GetCovers();
        } catch (e) {
            PushToast({theme: "error", content: "Couldn't load covers: " + e.message});
            return;
        }
        this.Render();
    }

    Render() {
        this.grid.innerHTML = "";
        for (const cover of this.covers) {
            this.grid.appendChild(this.Tile(cover));
        }

        if (this.covers.length === 0) {
            this.empty.classList.remove("hidden");
        } else {
            this.empty.classList.add("hidden");
        }

        this.UpdateCount();
    }

    UpdateCount() {
        let hidden = 0;
        for (const cover of this.covers) {
            if (cover.Hidden) {
                hidden++;
            }
        }
        this.count.innerText = this.covers.length + " covers, " + hidden + " hidden";
    }

    Tile(cover) {
        let images = cover.Images;
        if (typeof images === "string") {
            images = JSON.parse(images);
        }

        const tile = D2.Div("ca-tile", () => {
            const img = D2.Image("", images[0]);
            img.loading = "lazy";
            img.draggable = false;
            D2.BaseIcon("iconoir-eye-closed");
        });

        tile.setAttribute("tooltip", cover.Name);
        tile.classList.toggle("is-hidden", cover.Hidden);

        tile.addEventListener("click", async () => {
            if (tile.classList.contains("saving")) {
                return;
            }

            const hidden = !cover.Hidden;
            tile.classList.add("saving");
            try {
                await SetCoverHidden(cover.Link, hidden);
                cover.Hidden = hidden;
                tile.classList.toggle("is-hidden", hidden);
                this.UpdateCount();
            } catch (e) {
                PushToast({theme: "error", content: "Couldn't save: " + e.message});
            }
            tile.classList.remove("saving");
        });

        return tile;
    }
}

new CoversAdmin(document.getElementById("covers-admin"));
