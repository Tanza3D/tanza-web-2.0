import {D2} from "./d2";

export function ImageUrl(item, name) {
    if (name.startsWith("http")) {
        return name;
    }
    return "/img/portfolio/" + item.ID + "/" + name;
}

// true if any of the image is see-through, probably a logo
export function HasTransparency(image) {
    var size = 32;
    var canvas = D2.Custom("canvas", "");
    canvas.width = size;
    canvas.height = size;

    var context = canvas.getContext("2d", {willReadFrequently: true});
    context.drawImage(image, 0, 0, size, size);

    var pixels;
    try {
        pixels = context.getImageData(0, 0, size, size).data;
    } catch (e) {
        // other sites' images can't be read, assume solid
        return false;
    }

    for (var x = 3; x < pixels.length; x += 4) {
        if (pixels[x] < 250) return true;
    }
    return false;
}
