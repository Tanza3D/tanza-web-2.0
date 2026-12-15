import {D2} from "../utils/d2";
import {PushToast} from "../ui/toasts";

// floating panel that shows upload progress, shared by the admin pages
export class UploadQueue {
    el;
    list;
    title;
    jobs = [];
    hideTimeout = null;

    constructor() {
        this.el = D2.Div("upload-queue hidden-naf", () => {
            D2.Div("upload-queue-header", () => {
                this.title = D2.Text("h3", "Uploading");
                const close = D2.IconoirButton("xmark", "", "small");
                close.addEventListener("click", () => {
                    this.hide();
                });
            });
            this.list = D2.Div("upload-queue-list");
        });
        document.body.appendChild(this.el);
    }

    add(label, file = null) {
        clearTimeout(this.hideTimeout);
        this.el.classList.remove("hidden-naf");

        const job = {
            state: "running"
        };
        let thumbUrl = null;

        job.el = D2.Div("upload-job", () => {
            if (file) {
                thumbUrl = URL.createObjectURL(file);
                D2.Image("upload-job-thumb", thumbUrl);
            }
            D2.Div("upload-job-info", () => {
                job.label = D2.Text("p", label, "upload-job-label");
                job.status = D2.Text("span", "Waiting", "upload-job-status");
                D2.Div("upload-job-bar", () => {
                    job.bar = D2.Div("upload-job-fill");
                });
            });
        });
        this.list.prepend(job.el);

        job.progress = (fraction) => {
            job.bar.style.width = (fraction * 100) + "%";
            if (fraction >= 1) {
                job.status.innerText = "Processing";
            } else {
                job.status.innerText = Math.round(fraction * 100) + "%";
            }
        };

        job.done = (text = "Done") => {
            job.state = "done";
            job.el.classList.remove("warning");
            job.el.classList.add("done");
            job.bar.style.width = "100%";
            job.status.innerText = text;
            if (thumbUrl) {
                URL.revokeObjectURL(thumbUrl);
            }
            this.update();
        };

        job.fail = (text = "Failed") => {
            job.state = "failed";
            job.el.classList.add("failed");
            job.status.innerText = text;
            this.update();
        };

        // onDelete should get rid of the new copy, and throw if it couldn't
        job.warn = (duplicates, onDelete) => {
            job.state = "warning";
            job.el.classList.add("warning");
            job.status.innerText = "Possible duplicate";

            const warning = D2.Div("upload-job-warning", () => {
                for (const duplicate of duplicates) {
                    for (const match of duplicate.Matches) {
                        D2.Div("upload-job-match", () => {
                            D2.Image("upload-job-match-thumb", duplicate.Url);
                            D2.BaseIcon("iconoir-arrow-right");
                            D2.Image("upload-job-match-thumb", match.Url);
                            D2.Div("upload-job-match-info", () => {
                                const link = D2.Link(match.Name, "upload-job-match-name", "/admin/portfolio/" + match.ID);
                                link.target = "_blank";
                                D2.Text("span", Similarity(match.Distance) + "% similar", "upload-job-match-score");
                            });
                        });
                    }
                }

                D2.Div("upload-job-actions", () => {
                    const remove = D2.IconoirButton("trash", "Delete new upload", "small danger");
                    const keep = D2.IconoirButton("check", "Keep it", "small");

                    remove.addEventListener("click", async () => {
                        remove.disabled = true;
                        keep.disabled = true;
                        try {
                            await onDelete();
                        } catch (e) {
                            remove.disabled = false;
                            keep.disabled = false;
                            PushToast({theme: "error", content: "Couldn't delete: " + e.message});
                            return;
                        }
                        warning.remove();
                        job.done("Deleted");
                    });

                    keep.addEventListener("click", () => {
                        warning.remove();
                        job.done("Kept");
                    });
                });
            });
            job.el.appendChild(warning);

            // pop back up in case it was closed mid upload
            clearTimeout(this.hideTimeout);
            this.el.classList.remove("hidden-naf");
            this.update();
        };

        this.jobs.push(job);
        this.update();
        return job;
    }

    update() {
        let running = 0;
        let failed = 0;
        let warnings = 0;
        for (const job of this.jobs) {
            if (job.state === "running") {
                running++;
            }
            if (job.state === "failed") {
                failed++;
            }
            if (job.state === "warning") {
                warnings++;
            }
        }

        if (running > 0) {
            this.title.innerText = "Uploading " + running + (running === 1 ? " item" : " items");
            return;
        }

        // stays open until every warning has been dealt with
        if (warnings > 0) {
            this.title.innerText = warnings + (warnings === 1 ? " possible duplicate" : " possible duplicates");
            return;
        }

        if (failed > 0) {
            this.title.innerText = failed + (failed === 1 ? " upload failed" : " uploads failed");
            return;
        }

        this.title.innerText = "All done";
        this.hideTimeout = setTimeout(() => {
            this.hide();
        }, 4000);
    }

    hide() {
        this.el.classList.add("hidden-naf");
        // keep anything still going or waiting on a duplicate decision, clear the rest
        this.jobs = this.jobs.filter((job) => {
            if (job.state === "running" || job.state === "warning") {
                return true;
            }
            job.el.remove();
            return false;
        });
    }
}

// hashes are 64 bits, distance is how many of them differ
function Similarity(distance) {
    return Math.round((64 - distance) / 64 * 100);
}
