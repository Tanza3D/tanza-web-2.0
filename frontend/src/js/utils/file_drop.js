import {D2} from "./d2";
import {IsImageFile} from "./portfolio_admin";

// calls back with image files dropped anywhere on the page or pasted.
// elements with [data-drop-target] get highlighted and passed back as the target
export function ListenForFiles(callback, overlayText = "Drop to upload") {
    let internalDrag = false;
    let depth = 0;
    let hovered = null;

    const overlay = D2.Div("file-drop-overlay", () => {
        D2.Div("file-drop-label", () => {
            D2.BaseIcon("iconoir-cloud-upload");
            D2.Text("p", overlayText);
        });
    });
    document.body.appendChild(overlay);

    function hasFiles(e) {
        if (!e.dataTransfer) {
            return false;
        }
        return [...e.dataTransfer.types].includes("Files");
    }

    function setHovered(el) {
        if (hovered === el) {
            return;
        }
        if (hovered) {
            hovered.classList.remove("drop-hover");
        }
        hovered = el;
        if (hovered) {
            hovered.classList.add("drop-hover");
        }
    }

    function stop() {
        depth = 0;
        document.body.classList.remove("file-dragging");
        setHovered(null);
    }

    // dragging images around inside the page shouldn't count
    document.addEventListener("dragstart", () => {
        internalDrag = true;
    });
    document.addEventListener("dragend", () => {
        internalDrag = false;
    });

    window.addEventListener("dragenter", (e) => {
        if (internalDrag || !hasFiles(e)) {
            return;
        }
        e.preventDefault();
        depth++;
        document.body.classList.add("file-dragging");
    });

    window.addEventListener("dragleave", (e) => {
        if (internalDrag || !hasFiles(e)) {
            return;
        }
        depth--;
        if (depth <= 0) {
            stop();
        }
    });

    window.addEventListener("dragover", (e) => {
        if (internalDrag || !hasFiles(e)) {
            return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setHovered(e.target.closest("[data-drop-target]"));
    });

    window.addEventListener("drop", (e) => {
        if (internalDrag || !hasFiles(e)) {
            return;
        }
        e.preventDefault();
        const target = e.target.closest("[data-drop-target]");
        stop();

        const files = [...e.dataTransfer.files].filter(IsImageFile);
        if (files.length > 0) {
            callback(files, target, e);
        }
    });

    document.addEventListener("paste", (e) => {
        if (!e.clipboardData) {
            return;
        }
        const files = [...e.clipboardData.files].filter(IsImageFile);
        if (files.length === 0) {
            return;
        }
        e.preventDefault();
        callback(files, null, e);
    });
}
