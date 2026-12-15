import '../../css/views/portfolio_admin.css'
import {marked} from "marked";
import {D2} from "../utils/d2";
import {debounce} from "../utils/debounce";
import {SanitizeHTML} from "../utils/sanitize";
import {OrderableData} from "../utils/orderable_data";
import {PushToast} from "../ui/toasts";
import {Modal, ModalButton} from "../ui/overlay";
import {UploadQueue} from "../elements/upload-queue";
import {ListenForFiles} from "../utils/file_drop";
import {
    AddImages,
    DateToInput,
    DeleteItems,
    ImageUrl,
    InputToDate,
    KeyFromName,
    NowForInput,
    ParseCaptions,
    ParseItem,
    RegenerateCover,
    SetFields,
    SetImages
} from "../utils/portfolio_admin";

const SETTINGS_KEY = "tanza-admin-portfolio-edit";

class ImageList extends OrderableData {
    editor;

    constructor(editor) {
        super();
        this.editor = editor;
        this.list.classList.add("pe-image-list");
    }

    // fires after a drag reorder
    change() {
        this.editor.SaveImageOrder();
    }

    render(image) {
        const index = this.items.indexOf(image);
        let handle;

        const el = D2.Div("pe-image", () => {
            handle = D2.Div("pe-image-handle", () => {
                D2.BaseIcon("iconoir-drag");
            });

            const img = D2.Image("pe-image-preview", ImageUrl(this.editor.item, image.Name));
            img.draggable = false;
            img.loading = "lazy";

            D2.Div("pe-image-info", () => {
                if (index === 0) {
                    D2.Text("span", "Cover", "pe-badge cover");
                } else {
                    D2.Text("span", "#" + index, "pe-badge");
                }
                D2.Text("p", image.Name, "pe-image-name");

                D2.Div("pe-image-actions", () => {
                    if (index > 0) {
                        const cover = D2.IconoirButton("star", "", "small");
                        cover.setAttribute("tooltip", "Make this the cover");
                        cover.addEventListener("click", () => {
                            this.editor.MakeCover(image.Name);
                        });
                    }

                    const remove = D2.IconoirButton("trash", "", "small danger");
                    remove.setAttribute("tooltip", "Remove image");
                    remove.addEventListener("click", () => {
                        this.editor.RemoveImage(image.Name);
                    });
                });
            });

            const caption = D2.Input("Caption", "text", this.editor.captions[image.Name] || "");
            caption.classList.add("pe-image-caption");
            caption.addEventListener("input", () => {
                this.editor.captions[image.Name] = caption.value;
                this.editor.UpdateDirty();
            });
        });

        el._dragHandle = handle;
        return el;
    }
}

class PortfolioEditor {
    item;
    saved = {};
    inputs = {};
    // file name => caption, what the caption inputs are showing
    captions = {};
    dirty = false;
    syncChain = Promise.resolve();
    settings = {
        view: "split"
    };

    queue = new UploadQueue();

    constructor(outer, item) {
        this.outer = outer;
        this.item = ParseItem(item);
        this.LoadSettings();
        this.captions = Object.assign({}, this.item.Captions);
        this.imageList = new ImageList(this);
        this.Build();
        this.SetItem(this.item);
        this.FillInputs();
        this.BindKeys();

        ListenForFiles((files) => {
            this.AddFiles(files);
        }, "Drop images to add them to this item");

        window.addEventListener("beforeunload", (e) => {
            if (this.dirty) {
                e.preventDefault();
                e.returnValue = "";
            }
        });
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
            // not a big deal
        }
    }

    // -- building --

    Build() {
        const index = portfolioOrder.findIndex((entry) => parseInt(entry.ID) === this.item.ID);
        const previous = portfolioOrder[index - 1];
        const next = portfolioOrder[index + 1];

        const root = D2.Div("pe-root", () => {
            D2.Div("pe-topbar", () => {
                D2.DivLink("/admin/portfolio", "button small icon-button glyph-button", () => {
                    D2.BaseIcon("iconoir-arrow-left");
                    D2.Text("p", "All items");
                });

                D2.Div("pe-nav", () => {
                    this.NavButton(previous, "nav-arrow-left", "Newer");
                    D2.Text("p", (index + 1) + " / " + portfolioOrder.length, "pe-position");
                    this.NavButton(next, "nav-arrow-right", "Older");
                });

                this.status = D2.Text("p", "", "pe-status");

                this.viewLink = D2.DivLink("/portfolio/" + this.item.Key, "button small icon-button glyph-button", () => {
                    D2.BaseIcon("iconoir-open-new-window");
                    D2.Text("p", "View");
                });
                this.viewLink.target = "_blank";

                const remove = D2.IconoirButton("trash", "Delete", "small danger");
                remove.addEventListener("click", () => {
                    this.ConfirmDelete();
                });

                this.saveButton = D2.IconoirButton("floppy-disk", "Save", "cta");
                this.saveButton.setAttribute("tooltip", "Ctrl+S");
                this.saveButton.addEventListener("click", () => {
                    this.Save();
                });
            });

            D2.Div("pe-layout", () => {
                D2.Div("pe-images", () => {
                    D2.Div("pe-section-header", () => {
                        D2.Text("h3", "Images");
                        this.imageCount = D2.Text("span", "", "pe-count");
                        const regen = D2.IconoirButton("refresh-double", "", "small");
                        regen.classList.add("right");
                        regen.setAttribute("tooltip", "Rebuild the cover thumbnails");
                        regen.addEventListener("click", () => {
                            this.Regenerate();
                        });
                    });

                    D2.Text("p", "Drag to reorder. The first image is the cover.", "pe-hint");
                    D2._currentParent.appendChild(this.imageList.list);

                    this.addTile = D2.Div("pe-add-tile", () => {
                        D2.BaseIcon("iconoir-media-image-plus");
                        D2.Text("p", "Add images");
                        D2.Text("span", "click, drop or paste");
                    });
                    this.addTile.setAttribute("data-drop-target", "");
                    this.addTile.addEventListener("click", () => {
                        this.fileInput.click();
                    });

                    this.fileInput = D2.CustomPlus("input", "", {
                        type: "file",
                        accept: "image/*",
                        multiple: ""
                    });
                    this.fileInput.style.display = "none";
                });

                D2.Div("pe-form", () => {
                    D2.Div("pe-row", () => {
                        this.Field("Title", () => {
                            this.inputs.Name = D2.Input("Title", "text");
                        });
                        this.Field("URL key", () => {
                            D2.Div("pe-inline", () => {
                                this.inputs.Key = D2.Input("tanza-banner", "text");
                                const fromTitle = D2.BaseButton("From title", "button small");
                                fromTitle.addEventListener("click", () => {
                                    this.inputs.Key.value = KeyFromName(this.inputs.Name.value);
                                    this.UpdateDirty();
                                });
                            });
                        });
                        this.Field("Link", () => {
                            this.inputs.Link = D2.Input("https://…", "text");
                        });
                    });

                    D2.Div("pe-row", () => {
                        this.Field("Type", () => {
                            this.inputs.Type = D2.Input("branding, website, cover…", "text");
                            this.inputs.Type.setAttribute("list", "pe-types");
                            D2.Custom("datalist", "", () => {
                                for (const type of portfolioTypes) {
                                    D2.CustomPlus("option", "", {value: type});
                                }
                            }).id = "pe-types";
                        });
                        this.Field("Date", () => {
                            D2.Div("pe-inline", () => {
                                this.inputs.Date = D2.Input("", "datetime-local");
                                const now = D2.BaseButton("Now", "button small");
                                now.addEventListener("click", () => {
                                    this.inputs.Date.value = NowForInput();
                                    this.UpdateDirty();
                                });
                            });
                        });
                        this.Field("Visible", () => {
                            const label = D2.Label("", () => {
                                this.inputs.Visible = D2.Checkbox(false, "toggle");
                                this.visibleText = D2.Text("p", "");
                            });
                            label.className = "toggle-text pe-visible";
                        }, "pe-field-small");
                    });

                    D2.Div("pe-field pe-content", () => {
                        D2.Div("pe-section-header", () => {
                            D2.Text("h3", "Content");
                            this.viewButtons = {};
                            D2.Div("pe-segment right", () => {
                                this.viewButtons["write"] = D2.BaseButton("Write", "pill-button");
                                this.viewButtons["split"] = D2.BaseButton("Split", "pill-button");
                                this.viewButtons["preview"] = D2.BaseButton("Preview", "pill-button");
                            });
                        });
                        this.editorArea = D2.Div("pe-editor", () => {
                            this.inputs.Content = D2.TextArea("Description in markdown, shown beside the images.", 22);
                            this.preview = D2.Div("pe-preview markdown-content");
                        });
                    });
                });
            });
        });

        this.outer.appendChild(root);

        for (const view in this.viewButtons) {
            this.viewButtons[view].addEventListener("click", () => {
                this.settings.view = view;
                this.SaveSettings();
                this.UpdateView();
            });
        }

        for (const key in this.inputs) {
            const event = this.inputs[key].type === "checkbox" ? "change" : "input";
            this.inputs[key].addEventListener(event, () => {
                this.UpdateDirty();
            });
        }

        this.inputs.Visible.addEventListener("change", () => {
            this.UpdateVisibleText();
        });

        // tidy it up once they're done typing so they see what the url will be
        this.inputs.Key.addEventListener("blur", () => {
            if (this.inputs.Key.value.trim() === "") {
                return;
            }
            this.inputs.Key.value = KeyFromName(this.inputs.Key.value);
            this.UpdateDirty();
        });

        this.inputs.Content.addEventListener("input", debounce(() => {
            this.RenderPreview();
        }, 150));

        this.fileInput.addEventListener("change", () => {
            const files = [...this.fileInput.files];
            this.fileInput.value = "";
            this.AddFiles(files);
        });

        this.UpdateView();
    }

    Field(label, children, className = "") {
        return D2.Div("pe-field " + className, () => {
            D2.Text("h3", label);
            children();
        });
    }

    NavButton(entry, icon, label) {
        if (!entry) {
            const button = D2.IconoirButton(icon, "", "small disabled");
            return button;
        }
        const link = D2.DivLink("/admin/portfolio/" + entry.ID, "button small icon-button glyph-button", () => {
            D2.BaseIcon("iconoir-" + icon);
        });
        link.setAttribute("tooltip", label + ": " + entry.Name);
        return link;
    }

    BindKeys() {
        document.addEventListener("keydown", (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                e.preventDefault();
                this.Save();
            }
        });
    }

    // -- state --

    // what the inputs should look like for a given item, also what "saved" means
    Snapshot(item) {
        return {
            Name: item.Name || "",
            Key: item.Key || "",
            Captions: this.CaptionsString(item.Captions),
            Link: item.Link || "",
            Type: item.Type || "",
            Date: InputToDate(DateToInput(item.Date)),
            Visible: item.Visible === 1 ? 1 : 0,
            Content: item.Content || ""
        };
    }

    Values() {
        // a blank key isn't something we can save, so it just counts as unchanged
        let key = this.saved.Key;
        if (this.inputs.Key.value.trim() !== "") {
            key = KeyFromName(this.inputs.Key.value);
        }

        return {
            Name: this.inputs.Name.value,
            Key: key,
            Captions: this.CaptionsString(this.captions),
            Link: this.inputs.Link.value.trim(),
            Type: this.inputs.Type.value.trim(),
            Date: InputToDate(this.inputs.Date.value),
            Visible: this.inputs.Visible.checked ? 1 : 0,
            Content: this.inputs.Content.value
        };
    }

    FillInputs() {
        this.saved = this.Snapshot(this.item);
        this.inputs.Name.value = this.saved.Name;
        this.inputs.Key.value = this.saved.Key;
        this.inputs.Link.value = this.saved.Link;
        this.inputs.Type.value = this.saved.Type;
        this.inputs.Date.value = DateToInput(this.item.Date);
        this.inputs.Visible.checked = this.saved.Visible === 1;
        this.inputs.Content.value = this.saved.Content;
        this.UpdateVisibleText();
        this.UpdateDirty();
        this.RenderPreview();
    }

    // json in image order with empty ones left out, so it compares the same way every time
    CaptionsString(captions) {
        const clean = {};
        for (const name of this.item.Images) {
            const caption = (captions[name] || "").trim();
            if (caption !== "") {
                clean[name] = caption;
            }
        }
        return JSON.stringify(clean);
    }

    Changed() {
        const values = this.Values();
        const changed = {};
        for (const key in values) {
            if (values[key] !== this.saved[key]) {
                changed[key] = values[key];
            }
        }
        return changed;
    }

    UpdateDirty() {
        this.dirty = Object.keys(this.Changed()).length > 0;
        this.saveButton.classList.toggle("pe-unsaved", this.dirty);
        if (this.dirty) {
            this.SetStatus("Unsaved changes", "warning");
        } else if (this.status.dataset.state === "warning") {
            this.SetStatus("", "");
        }
    }

    UpdateVisibleText() {
        if (this.inputs.Visible.checked) {
            this.visibleText.innerText = "Shown on the site";
        } else {
            this.visibleText.innerText = "Hidden";
        }
    }

    SetStatus(text, state = "") {
        this.status.innerText = text;
        this.status.dataset.state = state;
    }

    SetBusy(busy) {
        this.outer.classList.toggle("pe-busy", busy);
        this.inputs.Content.readOnly = busy;
    }

    SetItem(item) {
        this.item = item;
        this.imageList.items = item.Images.map((name, i) => {
            return {
                Id: i + 1,
                Name: name
            };
        });
        this.imageList.renderList();
        this.imageCount.innerText = item.Images.length;
    }

    UpdateView() {
        for (const view in this.viewButtons) {
            this.viewButtons[view].classList.toggle("active", view === this.settings.view);
        }
        this.editorArea.dataset.view = this.settings.view;
        this.RenderPreview();
    }

    RenderPreview() {
        if (this.settings.view === "write") {
            return;
        }
        this.preview.innerHTML = SanitizeHTML(marked.parse(this.inputs.Content.value));
    }

    // -- saving --

    async Save(quiet = false) {
        const changed = this.Changed();
        if (Object.keys(changed).length === 0) {
            if (!quiet) {
                this.SetStatus("Nothing to save", "ok");
            }
            return true;
        }

        if (this.Values().Name.trim() === "") {
            PushToast({theme: "warning", content: "Give it a title first"});
            return false;
        }

        this.SetStatus("Saving…", "");
        try {
            await SetFields([this.item.ID], changed);
        } catch (e) {
            this.SetStatus("Couldn't save", "error");
            PushToast({theme: "error", content: "Couldn't save: " + e.message});
            return false;
        }

        Object.assign(this.saved, changed);
        Object.assign(this.item, changed);
        if (changed.Captions) {
            this.item.Captions = ParseCaptions(changed.Captions);
        }
        if (changed.Key) {
            this.inputs.Key.value = changed.Key;
            this.viewLink.href = "/portfolio/" + changed.Key;
        }
        if (changed.Name) {
            const title = document.querySelector(".admin_header-title strong");
            if (title) {
                title.innerText = changed.Name;
            }
        }

        this.UpdateDirty();
        this.SetStatus("Saved", "ok");
        return true;
    }

    // image changes can drop captions on the server, so save first and take the server's copy after.
    // chained so drops and reorders that happen quickly don't trip over each other
    Sync(task) {
        const run = this.syncChain.then(() => {
            return this.RunSync(task);
        });
        this.syncChain = run.catch(() => {
        });
        return run;
    }

    async RunSync(task) {
        this.SetBusy(true);
        try {
            const ok = await this.Save(true);
            if (!ok) {
                throw new Error("Couldn't save your changes first");
            }

            const updated = await task();
            Object.assign(this.item, updated);

            this.captions = Object.assign({}, this.item.Captions);
            this.saved.Captions = this.CaptionsString(this.item.Captions);
            this.SetItem(this.item);
            this.UpdateDirty();
            return this.item;
        } finally {
            this.SetBusy(false);
        }
    }

    // -- images --

    async SaveImageOrder() {
        const names = this.imageList.items.map((image) => image.Name);
        if (names.join("/") === this.item.Images.join("/")) {
            return;
        }
        await this.ChangeImages(names, "Order saved");
    }

    async MakeCover(name) {
        const names = [name];
        for (const other of this.item.Images) {
            if (other !== name) {
                names.push(other);
            }
        }
        await this.ChangeImages(names, "Cover updated");
    }

    RemoveImage(name) {
        if (this.item.Images.length === 1) {
            PushToast({theme: "warning", content: "An item needs at least one image"});
            return;
        }

        const modal = new Modal("Remove this image?", "It gets moved into img/portfolio/_trash, and its caption goes with it.", [
            new ModalButton("Cancel", () => {
                modal.close();
            }),
            new ModalButton("Remove", () => {
                modal.close();
                const names = this.item.Images.filter((other) => other !== name);
                this.ChangeImages(names, "Image removed");
            })
        ]);
    }

    async ChangeImages(names, doneText) {
        try {
            await this.Sync(() => {
                return SetImages(this.item.ID, names);
            });
            this.SetStatus(doneText, "ok");
        } catch (e) {
            PushToast({theme: "error", content: e.message});
            // put the list back how the server has it
            this.SetItem(this.item);
        }
    }

    async AddFiles(files) {
        if (files.length === 0) {
            return;
        }

        const label = files.length === 1 ? files[0].name : files.length + " images";
        const job = this.queue.add(label, files[0]);
        let duplicates = [];

        try {
            await this.Sync(async () => {
                const result = await AddImages(this.item.ID, files, (fraction) => {
                    job.progress(fraction);
                });
                duplicates = result.duplicates;
                return result.item;
            });
        } catch (e) {
            job.fail(e.message);
            return;
        }
        job.done("Added");

        if (duplicates.length > 0) {
            job.warn(duplicates, async () => {
                const flagged = duplicates.map((duplicate) => duplicate.Image);
                const names = this.item.Images.filter((name) => !flagged.includes(name));
                await this.Sync(() => {
                    return SetImages(this.item.ID, names);
                });
                this.SetStatus("Duplicate removed", "ok");
            });
        }
    }

    async Regenerate() {
        try {
            await this.Sync(() => {
                return RegenerateCover(this.item.ID);
            });
            PushToast({theme: "success", content: "Cover thumbnails rebuilt"});
        } catch (e) {
            PushToast({theme: "error", content: e.message});
        }
    }

    ConfirmDelete() {
        const modal = new Modal("Delete this item?", "Its folder gets moved into img/portfolio/_trash, so the images aren't gone for good.", [
            new ModalButton("Cancel", () => {
                modal.close();
            }),
            new ModalButton("Delete", async () => {
                modal.close();
                try {
                    await DeleteItems([this.item.ID]);
                } catch (e) {
                    PushToast({theme: "error", content: "Couldn't delete: " + e.message});
                    return;
                }
                this.dirty = false;
                location.href = "/admin/portfolio";
            })
        ]);
    }
}

new PortfolioEditor(document.getElementById("portfolio-edit"), info);
