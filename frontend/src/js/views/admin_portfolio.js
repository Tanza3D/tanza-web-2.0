import '../../css/views/portfolio_admin.css'
import {D2} from "../utils/d2";
import {debounce} from "../utils/debounce";
import {PushToast} from "../ui/toasts";
import {Modal, ModalButton} from "../ui/overlay";
import {UploadQueue} from "../elements/upload-queue";
import {ListenForFiles} from "../utils/file_drop";
import {
    AddImages,
    CoverUrl,
    DateToInput,
    DeleteItems,
    GetItems,
    InputToDate,
    IsImageFile,
    NameFromFile,
    RunLimited,
    SetFields,
    SetImages,
    UploadItem
} from "../utils/portfolio_admin";

// bumped so the old "one item per image" default doesn't stick around
const SETTINGS_KEY = "tanza-admin-portfolio-2";
const UPLOADS_AT_ONCE = 3;

class PortfolioAdmin {
    items = [];
    shown = []; // items after filters, in display order
    rows = new Map();
    selected = new Set();
    fresh = new Set();
    lastClicked = null;
    pickTarget = null;

    filters = {
        search: "",
        visibility: "all",
        type: "all",
        sort: "date-desc"
    };
    settings = {
        mode: "single",
        hidden: true
    };

    queue = new UploadQueue();

    constructor(outer) {
        this.outer = outer;
        this.LoadSettings();
        this.Build();
        this.BindKeys();
        this.Load();

        ListenForFiles((files, target) => {
            this.HandleFiles(files, target);
        }, "Drop images to upload, or onto a row to add to it");
    }

    LoadSettings() {
        try {
            const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
            if (saved) {
                Object.assign(this.settings, saved);
            }
        } catch (e) {
            // nothing saved yet
        }
    }

    SaveSettings() {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
        } catch (e) {
            // private mode or whatever, not a big deal
        }
    }

    Build() {
        const root = D2.Div("pa-root", () => {
            D2.Div("pa-uploadbar", () => {
                const upload = D2.IconoirButton("upload", "Upload images", "cta");
                upload.addEventListener("click", () => {
                    this.pickTarget = null;
                    this.fileInput.click();
                });

                this.modeButtons = {};
                D2.Div("pa-segment", () => {
                    this.modeButtons["single"] = D2.BaseButton("All in one item", "pill-button");
                    this.modeButtons["separate"] = D2.BaseButton("One item per image", "pill-button");
                });
                for (const mode in this.modeButtons) {
                    this.modeButtons[mode].addEventListener("click", () => {
                        this.settings.mode = mode;
                        this.SaveSettings();
                        this.UpdateUploadBar();
                    });
                }

                const hiddenLabel = D2.Label("", () => {
                    this.hiddenToggle = D2.Checkbox(this.settings.hidden, "toggle");
                    D2.Text("p", "Upload as hidden");
                });
                hiddenLabel.className = "toggle-text";
                this.hiddenToggle.addEventListener("change", () => {
                    this.settings.hidden = this.hiddenToggle.checked;
                    this.SaveSettings();
                });

                D2.Text("p", "You can also drop or paste images anywhere on this page.", "pa-hint");

                this.fileInput = D2.CustomPlus("input", "", {
                    type: "file",
                    accept: "image/*",
                    multiple: ""
                });
                this.fileInput.style.display = "none";
            });

            D2.Div("pa-toolbar", () => {
                D2.Div("pa-search", () => {
                    D2.BaseIcon("iconoir-search");
                    this.search = D2.Input("Search names, types or ids", "text");
                });

                this.visibilityPills = D2.Div("pa-pills", () => {
                    const options = [["all", "All"], ["visible", "Visible"], ["hidden", "Hidden"]];
                    for (const [value, label] of options) {
                        const pill = D2.BaseButton(label, "pill-button");
                        pill.dataset.value = value;
                        pill.addEventListener("click", () => {
                            this.filters.visibility = value;
                            this.Render();
                        });
                    }
                });

                this.sort = D2.Custom("select", "input pa-sort", () => {
                    D2.CustomPlus("option", "", {value: "date-desc", innerText: "Newest first"});
                    D2.CustomPlus("option", "", {value: "date-asc", innerText: "Oldest first"});
                    D2.CustomPlus("option", "", {value: "name", innerText: "Name"});
                    D2.CustomPlus("option", "", {value: "images", innerText: "Most images"});
                });

                this.count = D2.Text("p", "", "pa-count-text");
            });

            this.typePills = D2.Div("pa-pills pa-type-pills");

            D2.Div("pa-list-header", () => {
                this.selectAll = D2.Checkbox(false);
                D2.Text("p", "");
                D2.Text("p", "Name");
                D2.Text("p", "Type");
                D2.Text("p", "Date");
                D2.Text("p", "Images");
                D2.Text("p", "Visible");
                D2.Text("p", "");
            });

            this.list = D2.Div("pa-list");

            this.empty = D2.Div("pa-empty hidden", () => {
                D2.BaseIcon("iconoir-media-image");
                D2.Text("p", "Nothing matches those filters.");
            });

            D2.Text("p", "/ search · U upload · Ctrl+A select all · Shift+click select a range · Del delete · Esc clear selection", "pa-shortcuts");

            this.typesList = D2.CustomPlus("datalist", "", {id: "pa-types"});
        });

        this.bulkBar = D2.Div("pa-bulk", () => {
            this.bulkCount = D2.Text("p", "", "pa-bulk-count");

            const show = D2.IconoirButton("eye", "Show", "small");
            show.addEventListener("click", () => {
                this.BulkSet({Visible: 1});
            });

            const hide = D2.IconoirButton("eye-closed", "Hide", "small");
            hide.addEventListener("click", () => {
                this.BulkSet({Visible: 0});
            });

            D2.Div("pa-bulk-field", () => {
                this.bulkType = D2.Input("Set type", "text");
                this.bulkType.classList.add("small");
                this.bulkType.setAttribute("list", "pa-types");
                const apply = D2.IconoirButton("check", "", "small");
                apply.setAttribute("tooltip", "Apply type");
                apply.addEventListener("click", () => {
                    this.ApplyBulkType();
                });
            });
            this.bulkType.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    this.ApplyBulkType();
                }
            });

            D2.Div("pa-bulk-field", () => {
                this.bulkDate = D2.Input("", "datetime-local");
                this.bulkDate.classList.add("small");
                const apply = D2.IconoirButton("check", "", "small");
                apply.setAttribute("tooltip", "Apply date");
                apply.addEventListener("click", () => {
                    if (this.bulkDate.value === "") {
                        return;
                    }
                    this.BulkSet({Date: InputToDate(this.bulkDate.value)});
                });
            });

            const remove = D2.IconoirButton("trash", "Delete", "small danger");
            remove.addEventListener("click", () => {
                this.ConfirmDelete();
            });

            const clear = D2.IconoirButton("xmark", "", "small");
            clear.setAttribute("tooltip", "Clear selection (Esc)");
            clear.addEventListener("click", () => {
                this.ClearSelection();
            });
        });

        this.outer.appendChild(root);
        document.body.appendChild(this.bulkBar);

        this.fileInput.addEventListener("change", () => {
            const files = [...this.fileInput.files];
            const target = this.pickTarget;
            this.fileInput.value = "";
            this.pickTarget = null;

            if (target) {
                this.AddTo(target, files);
            } else {
                this.Upload(files);
            }
        });

        this.search.addEventListener("input", debounce(() => {
            this.filters.search = this.search.value.trim().toLowerCase();
            this.Render();
        }, 80));

        this.sort.addEventListener("change", () => {
            this.filters.sort = this.sort.value;
            this.Render();
        });

        this.selectAll.addEventListener("click", () => {
            if (this.AllShownSelected()) {
                this.ClearSelection();
            } else {
                this.SelectAllShown();
            }
        });

        this.UpdateUploadBar();
    }

    UpdateUploadBar() {
        for (const mode in this.modeButtons) {
            if (mode === this.settings.mode) {
                this.modeButtons[mode].classList.add("active");
            } else {
                this.modeButtons[mode].classList.remove("active");
            }
        }
    }

    BindKeys() {
        document.addEventListener("keydown", (e) => {
            const typing = e.target.closest && e.target.closest("input, textarea, select");

            if (typing) {
                if (e.key === "Escape" && e.target === this.search) {
                    this.search.value = "";
                    this.filters.search = "";
                    this.search.blur();
                    this.Render();
                }
                return;
            }

            if (e.key === "/") {
                e.preventDefault();
                this.search.focus();
                return;
            }

            if (e.key === "Escape") {
                this.ClearSelection();
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key === "a") {
                e.preventDefault();
                this.SelectAllShown();
                return;
            }

            if (e.key === "u" && !e.ctrlKey && !e.metaKey) {
                this.pickTarget = null;
                this.fileInput.click();
                return;
            }

            if (e.key === "Delete" && this.selected.size > 0) {
                this.ConfirmDelete();
            }
        });
    }

    async Load() {
        try {
            this.items = await GetItems();
        } catch (e) {
            PushToast({theme: "error", content: "Couldn't load the portfolio: " + e.message});
            return;
        }
        this.Render();
    }

    // -- filtering --

    Filtered() {
        const shown = this.items.filter((item) => {
            if (this.filters.visibility === "visible" && item.Visible !== 1) {
                return false;
            }
            if (this.filters.visibility === "hidden" && item.Visible === 1) {
                return false;
            }
            if (this.filters.type !== "all" && item.Type !== this.filters.type) {
                return false;
            }
            if (this.filters.search !== "") {
                const haystack = (item.Name + " " + item.Type + " " + item.ID).toLowerCase();
                if (!haystack.includes(this.filters.search)) {
                    return false;
                }
            }
            return true;
        });

        shown.sort((a, b) => {
            if (this.filters.sort === "date-asc") {
                return (a.Date || "").localeCompare(b.Date || "");
            }
            if (this.filters.sort === "name") {
                return (a.Name || "").localeCompare(b.Name || "");
            }
            if (this.filters.sort === "images") {
                return b.Images.length - a.Images.length;
            }
            return (b.Date || "").localeCompare(a.Date || "");
        });

        return shown;
    }

    UpdateTypes() {
        const counts = {};
        for (const item of this.items) {
            if (!item.Type) {
                continue;
            }
            if (!counts[item.Type]) {
                counts[item.Type] = 0;
            }
            counts[item.Type]++;
        }
        const types = Object.keys(counts).sort();

        // the selected type might have been renamed away
        if (this.filters.type !== "all" && !counts[this.filters.type]) {
            this.filters.type = "all";
        }

        this.typePills.innerHTML = "";
        this.typesList.innerHTML = "";

        const options = [["all", "All types", this.items.length]];
        for (const type of types) {
            options.push([type, type, counts[type]]);
        }

        for (const [value, label, count] of options) {
            const pill = D2.BaseButton(label, "pill-button", () => {
                D2.Text("span", count, "pa-pill-count");
            });
            if (this.filters.type === value) {
                pill.classList.add("active");
            }
            pill.addEventListener("click", () => {
                this.filters.type = value;
                this.Render();
            });
            this.typePills.appendChild(pill);
        }

        for (const type of types) {
            this.typesList.appendChild(D2.CustomPlus("option", "", {value: type}));
        }
    }

    Render() {
        this.UpdateTypes();
        this.shown = this.Filtered();

        // don't let bulk actions hit things you can't see
        const shownIds = new Set(this.shown.map((item) => item.ID));
        for (const id of [...this.selected]) {
            if (!shownIds.has(id)) {
                this.selected.delete(id);
            }
        }

        this.rows.clear();
        this.list.innerHTML = "";
        for (const item of this.shown) {
            this.list.appendChild(this.Row(item));
        }

        for (const pill of this.visibilityPills.children) {
            if (pill.dataset.value === this.filters.visibility) {
                pill.classList.add("active");
            } else {
                pill.classList.remove("active");
            }
        }

        this.UpdateCounts();
        this.UpdateSelection();
    }

    UpdateCounts() {
        if (this.shown.length === this.items.length) {
            this.count.innerText = this.items.length + " items";
        } else {
            this.count.innerText = this.shown.length + " of " + this.items.length + " items";
        }

        if (this.shown.length === 0) {
            this.empty.classList.remove("hidden");
        } else {
            this.empty.classList.add("hidden");
        }
    }

    // -- rows --

    Row(item) {
        let check;
        let visible;

        const row = D2.Div("pa-row", () => {
            check = D2.Checkbox(this.selected.has(item.ID));

            D2.DivLink("/admin/portfolio/" + item.ID, "pa-thumb", () => {
                const img = D2.Image("", CoverUrl(item));
                img.loading = "lazy";
                img.draggable = false;
            });

            const name = D2.Input("Name", "text", item.Name);
            this.Inline(item, name, "Name");

            const type = D2.Input("Type", "text", item.Type || "");
            type.setAttribute("list", "pa-types");
            this.Inline(item, type, "Type");

            const date = D2.Input("", "datetime-local", DateToInput(item.Date));
            this.Inline(item, date, "Date", InputToDate, DateToInput);

            D2.Text("p", item.Images.length, "pa-image-count");

            const visibleLabel = D2.Label("", () => {
                visible = D2.Checkbox(item.Visible === 1, "toggle");
            });
            visibleLabel.className = "pa-visible";

            D2.Div("pa-actions", () => {
                const add = D2.IconoirButton("media-image-plus", "", "small");
                add.setAttribute("tooltip", "Add images");
                add.addEventListener("click", () => {
                    this.pickTarget = item;
                    this.fileInput.click();
                });

                const view = D2.DivLink("/portfolio/" + item.Key, "button small icon-button glyph-button", () => {
                    D2.BaseIcon("iconoir-open-new-window");
                });
                view.target = "_blank";
                view.setAttribute("tooltip", "View on site");

                const edit = D2.DivLink("/admin/portfolio/" + item.ID, "button small icon-button glyph-button", () => {
                    D2.BaseIcon("iconoir-edit-pencil");
                    D2.Text("p", "Edit");
                });
            });
        });

        row.setAttribute("data-drop-target", "");
        row.dataset.id = item.ID;
        if (item.Visible !== 1) {
            row.classList.add("is-hidden");
        }
        if (this.fresh.has(item.ID)) {
            row.classList.add("fresh");
        }

        check.addEventListener("click", (e) => {
            this.ToggleSelect(item, e.shiftKey);
        });

        visible.addEventListener("change", async () => {
            const value = visible.checked ? 1 : 0;
            try {
                await SetFields([item.ID], {Visible: value});
                item.Visible = value;
                row.classList.toggle("is-hidden", value !== 1);
            } catch (e) {
                visible.checked = !visible.checked;
                PushToast({theme: "error", content: e.message});
            }
        });

        // clicking the empty bits of a row selects it too
        row.addEventListener("click", (e) => {
            if (e.target.closest("input, a, button, label, select")) {
                return;
            }
            this.ToggleSelect(item, e.shiftKey);
        });

        this.rows.set(item.ID, row);
        return row;
    }

    // saves a single field as soon as the input loses focus
    Inline(item, input, field, toValue = null, toInput = null) {
        const reset = () => {
            if (toInput) {
                input.value = toInput(item[field]);
            } else {
                input.value = item[field] || "";
            }
        };

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                input.blur();
            }
            if (e.key === "Escape") {
                reset();
                input.blur();
            }
        });

        input.addEventListener("change", async () => {
            let value = input.value;
            if (toValue) {
                value = toValue(value);
            }

            if (field === "Name" && value.trim() === "") {
                reset();
                return;
            }
            if (value === item[field]) {
                return;
            }

            const fields = {};
            fields[field] = value;

            input.classList.add("saving");
            try {
                await SetFields([item.ID], fields);
                item[field] = value;
                this.Flash(input, "saved");
                if (field === "Type") {
                    this.UpdateTypes();
                }
            } catch (e) {
                this.Flash(input, "save-failed");
                PushToast({theme: "error", content: "Couldn't save: " + e.message});
            }
            input.classList.remove("saving");
        });
    }

    Flash(el, className) {
        el.classList.remove(className);
        // restart the animation
        void el.offsetWidth;
        el.classList.add(className);
        setTimeout(() => {
            el.classList.remove(className);
        }, 1200);
    }

    // -- selection --

    ToggleSelect(item, shift = false) {
        if (shift && this.lastClicked !== null) {
            const from = this.shown.findIndex((i) => i.ID === this.lastClicked);
            const to = this.shown.findIndex((i) => i.ID === item.ID);
            if (from !== -1 && to !== -1) {
                const select = !this.selected.has(item.ID);
                for (let x = Math.min(from, to); x <= Math.max(from, to); x++) {
                    if (select) {
                        this.selected.add(this.shown[x].ID);
                    } else {
                        this.selected.delete(this.shown[x].ID);
                    }
                }
                this.lastClicked = item.ID;
                this.UpdateSelection();
                return;
            }
        }

        if (this.selected.has(item.ID)) {
            this.selected.delete(item.ID);
        } else {
            this.selected.add(item.ID);
        }
        this.lastClicked = item.ID;
        this.UpdateSelection();
    }

    AllShownSelected() {
        if (this.shown.length === 0) {
            return false;
        }
        for (const item of this.shown) {
            if (!this.selected.has(item.ID)) {
                return false;
            }
        }
        return true;
    }

    SelectAllShown() {
        for (const item of this.shown) {
            this.selected.add(item.ID);
        }
        this.UpdateSelection();
    }

    ClearSelection() {
        this.selected.clear();
        this.lastClicked = null;
        this.UpdateSelection();
    }

    UpdateSelection() {
        for (const [id, row] of this.rows) {
            const isSelected = this.selected.has(id);
            row.classList.toggle("selected", isSelected);
            row.querySelector(".checkbox").checked = isSelected;
        }

        const all = this.AllShownSelected();
        this.selectAll.checked = all;
        this.selectAll.indeterminate = !all && this.selected.size > 0;

        if (this.selected.size > 0) {
            this.bulkCount.innerText = this.selected.size + " selected";
            this.bulkBar.classList.add("open");
        } else {
            this.bulkBar.classList.remove("open");
        }
    }

    // -- bulk actions --

    async BulkSet(fields) {
        const ids = [...this.selected];
        if (ids.length === 0) {
            return;
        }

        try {
            await SetFields(ids, fields);
        } catch (e) {
            PushToast({theme: "error", content: "Couldn't update: " + e.message});
            return;
        }

        for (const item of this.items) {
            if (this.selected.has(item.ID)) {
                Object.assign(item, fields);
            }
        }

        PushToast({theme: "success", content: "Updated " + ids.length + (ids.length === 1 ? " item" : " items")});
        this.Render();
    }

    ApplyBulkType() {
        const type = this.bulkType.value.trim();
        if (type === "") {
            return;
        }
        this.BulkSet({Type: type});
        this.bulkType.value = "";
    }

    ConfirmDelete() {
        const ids = [...this.selected];
        if (ids.length === 0) {
            return;
        }

        const title = "Delete " + ids.length + (ids.length === 1 ? " item?" : " items?");
        const modal = new Modal(title, "Their folders get moved into img/portfolio/_trash, so the images aren't gone for good.", [
            new ModalButton("Cancel", () => {
                modal.close();
            }),
            new ModalButton("Delete", async () => {
                modal.close();
                try {
                    await DeleteItems(ids);
                } catch (e) {
                    PushToast({theme: "error", content: "Couldn't delete: " + e.message});
                    return;
                }
                const removed = new Set(ids);
                this.items = this.items.filter((item) => !removed.has(item.ID));
                this.selected.clear();
                PushToast({theme: "success", content: "Deleted " + ids.length + (ids.length === 1 ? " item" : " items")});
                this.Render();
            })
        ]);
    }

    // -- uploads --

    HandleFiles(files, target) {
        if (target && target.dataset.id) {
            const item = this.items.find((i) => i.ID === parseInt(target.dataset.id));
            if (item) {
                this.AddTo(item, files);
                return;
            }
        }
        this.Upload(files);
    }

    async Upload(files) {
        files = files.filter(IsImageFile);
        if (files.length === 0) {
            PushToast({theme: "warning", content: "None of those were images"});
            return;
        }

        const groups = [];
        if (this.settings.mode === "single") {
            groups.push(files);
        } else {
            for (const file of files) {
                groups.push([file]);
            }
        }

        // new stuff lands in whatever type you're looking at
        let type = "branding";
        if (this.filters.type !== "all") {
            type = this.filters.type;
        }

        const tasks = groups.map((group) => {
            return async () => {
                const name = NameFromFile(group[0]);
                let label = name;
                if (group.length > 1) {
                    label = name + " + " + (group.length - 1) + " more";
                }

                const job = this.queue.add(label, group[0]);
                try {
                    const result = await UploadItem(group, {
                        name: name,
                        type: type,
                        visible: this.settings.hidden ? 0 : 1
                    }, (fraction) => {
                        job.progress(fraction);
                    });
                    job.done();
                    this.InsertNew(result.item);
                    if (result.duplicates.length > 0) {
                        job.warn(result.duplicates, () => {
                            return this.RemoveDuplicates(result.item.ID, result.duplicates);
                        });
                    }
                    return result.item;
                } catch (e) {
                    job.fail(e.message);
                    return null;
                }
            };
        });

        const results = await RunLimited(tasks, UPLOADS_AT_ONCE);
        const created = results.filter((item) => item && item.ID);
        if (created.length > 0) {
            PushToast({theme: "success", content: "Uploaded " + created.length + (created.length === 1 ? " item" : " items")});
        }
    }

    // puts a new item at the top without rebuilding the list, so nothing you're typing in gets lost
    InsertNew(item) {
        this.items.unshift(item);
        this.shown.unshift(item);
        this.fresh.add(item.ID);
        this.list.prepend(this.Row(item));
        this.UpdateTypes();
        this.UpdateCounts();
    }

    async AddTo(item, files) {
        files = files.filter(IsImageFile);
        if (files.length === 0) {
            return;
        }

        const job = this.queue.add(files.length + " → " + item.Name, files[0]);
        let duplicates = [];
        try {
            const result = await AddImages(item.ID, files, (fraction) => {
                job.progress(fraction);
            });
            Object.assign(item, result.item);
            duplicates = result.duplicates;
            job.done("Added " + files.length);
        } catch (e) {
            job.fail(e.message);
            return;
        }

        const old = this.rows.get(item.ID);
        if (old) {
            const row = this.Row(item);
            old.replaceWith(row);
            this.Flash(row, "fresh");
            this.UpdateSelection();
        }

        if (duplicates.length > 0) {
            job.warn(duplicates, () => {
                return this.RemoveDuplicates(item.ID, duplicates);
            });
        }
    }

    // drops just the new images that matched something, or the whole item if that's all it has
    async RemoveDuplicates(id, duplicates) {
        const item = this.items.find((i) => i.ID === id);
        if (!item) {
            // already deleted some other way
            return;
        }

        const flagged = duplicates.map((duplicate) => duplicate.Image);
        const remaining = item.Images.filter((name) => !flagged.includes(name));

        if (remaining.length === 0) {
            await DeleteItems([item.ID]);
            this.items = this.items.filter((other) => other.ID !== item.ID);
            this.selected.delete(item.ID);
            this.Render();
            return;
        }

        const updated = await SetImages(item.ID, remaining);
        Object.assign(item, updated);

        const old = this.rows.get(item.ID);
        if (old) {
            const row = this.Row(item);
            old.replaceWith(row);
            this.UpdateSelection();
        }
    }
}

new PortfolioAdmin(document.getElementById("portfolio-admin"));
