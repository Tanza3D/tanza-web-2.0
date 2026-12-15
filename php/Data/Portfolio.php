<?php

namespace Data;

use Database\Connection;
use General;
use Image\Transform;

class Portfolio
{
    const ALLOWED_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "svg"];

    const WEBP_QUALITY = 85;

    // column => bind type, anything not in here can't be touched by SetFields
    const EDITABLE_FIELDS = [
        "Name" => "s",
        "Link" => "s",
        "Content" => "s",
        "Type" => "s",
        "Date" => "s",
        "Visible" => "i",
        "Key" => "s",
        "Captions" => "s"
    ];

    // fields that only make sense on one item at a time
    const SINGLE_FIELDS = ["Key", "Captions"];

    const KEY_MAX_LENGTH = 80;

    // how many bits two image hashes can differ by and still count as a possible duplicate
    const DUPLICATE_DISTANCE = 10;

    static function Folder($id)
    {
        return $_SERVER['DOCUMENT_ROOT'] . "/img/portfolio/" . intval($id);
    }

    static function Get($id)
    {
        $item = Connection::execSelect("SELECT * FROM Portfolio WHERE ID = ?", "i", [intval($id)]);
        if (count($item) == 0) {
            return null;
        }
        return $item[0];
    }

    static function GetByKey($key)
    {
        $item = Connection::execSelect("SELECT * FROM Portfolio WHERE `Key` = ?", "s", [$key]);
        if (count($item) == 0) {
            return null;
        }
        return $item[0];
    }

    static function Error($message)
    {
        echo json_encode(["error" => $message]);
    }

    // "Tanza Banner (2024)" => "tanza-banner-2024"
    static function KeyFromName($name)
    {
        $key = strtolower($name);
        $key = preg_replace('/[^a-z0-9]+/', "-", $key);
        $key = trim($key, "-");
        $key = substr($key, 0, self::KEY_MAX_LENGTH);
        $key = trim($key, "-");

        // all-number keys would clash with the old id links
        if ($key == "" || ctype_digit($key)) {
            $key = "item-" . $key;
            $key = trim($key, "-");
        }
        return $key;
    }

    // adds -2, -3 etc until nothing else is using it
    static function UniqueKey($key, $ignoreId = 0)
    {
        $base = $key;
        $number = 1;
        while (true) {
            $existing = self::GetByKey($key);
            if ($existing == null || intval($existing['ID']) == intval($ignoreId)) {
                return $key;
            }
            $number++;
            $key = $base . "-" . $number;
        }
    }

    static function GetCaptions($item)
    {
        $captions = json_decode($item['Captions'] ?? "", true);
        if (!is_array($captions)) {
            return [];
        }
        return $captions;
    }

    // only keeps captions for images the item actually has, empty ones get dropped
    static function CleanCaptions($captions, $images)
    {
        $clean = [];
        if (!is_array($captions)) {
            return $clean;
        }

        foreach ($captions as $name => $caption) {
            if (!in_array($name, $images, true)) {
                continue;
            }
            if (!is_string($caption)) {
                continue;
            }
            $caption = trim($caption);
            if ($caption == "") {
                continue;
            }
            $clean[$name] = $caption;
        }
        return $clean;
    }

    static function EncodeCaptions($captions)
    {
        if (count($captions) == 0) {
            return "{}";
        }
        return json_encode($captions);
    }

    // moves anything we don't want anymore out of the way instead of deleting it
    static function Trash($path, $trashName)
    {
        if (!file_exists($path)) {
            return;
        }

        $trash = $_SERVER['DOCUMENT_ROOT'] . "/img/portfolio/_trash";
        if (!is_dir($trash)) {
            mkdir($trash);
        }

        rename($path, $trash . "/" . time() . "-" . $trashName);
    }

    // moves uploaded files into the item folder, returns the new file names in upload order
    static function SaveFiles($files, $id, $existing = [])
    {
        $folder = self::Folder($id);
        if (!is_dir($folder)) {
            mkdir($folder);
        }

        $next = 0;
        foreach ($existing as $name) {
            $number = intval(pathinfo($name, PATHINFO_FILENAME));
            if ($number >= $next) {
                $next = $number + 1;
            }
        }

        $names = [];
        foreach ($files as $file) {
            if (is_array($file['tmp_name'])) {
                continue;
            }
            if (!is_uploaded_file($file['tmp_name'])) {
                continue;
            }

            $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
            if (!in_array($extension, self::ALLOWED_EXTENSIONS)) {
                continue;
            }

            while (count(glob($folder . "/" . $next . ".*")) > 0) {
                $next++;
            }

            $name = $next . "." . $extension;
            move_uploaded_file($file['tmp_name'], $folder . "/" . $name);
            $names[] = $name;
            $next++;
        }

        return $names;
    }

    // builds medium.webp / small.webp from the given image and stores the cover size
    static function GenerateCover($id, $name)
    {
        if (str_starts_with($name, "http")) {
            return false;
        }

        $folder = self::Folder($id);
        $data = @file_get_contents($folder . "/" . basename($name));
        if ($data === false) {
            return false;
        }

        // svgs and other weird stuff land here
        $image = @imagecreatefromstring($data);
        if ($image === false) {
            return false;
        }

        $originalWidth = imagesx($image);
        $originalHeight = imagesy($image);

        if ($originalHeight > $originalWidth + 2) {
            // tall image!
            $medium = Transform::ResizeWebpStr($image, 900, "width", self::WEBP_QUALITY);
        } else {
            $medium = Transform::ResizeWebpStr($image, 600, "height", self::WEBP_QUALITY);
        }
        $small = Transform::ResizeWebpStr($image, 250, "height", self::WEBP_QUALITY);

        file_put_contents($folder . "/medium.webp", $medium);
        file_put_contents($folder . "/small.webp", $small);

        $gcd = General::gcd($originalWidth, $originalHeight);
        $aspectRatioString = ($originalWidth / $gcd) . ":" . ($originalHeight / $gcd);

        Connection::execOperation("UPDATE Portfolio SET Ratio = ?, CoverWidth = ?, CoverHeight = ? WHERE ID = ?",
            "siii", [$aspectRatioString, $originalWidth, $originalHeight, intval($id)]);

        return true;
    }

    static function ImageHash($id, $name)
    {
        if (str_starts_with($name, "http")) {
            return null;
        }

        $data = @file_get_contents(self::Folder($id) . "/" . basename($name));
        if ($data === false) {
            return null;
        }

        // svgs land here, gd can't read them
        $image = @imagecreatefromstring($data);
        if ($image === false) {
            return null;
        }

        $hash = Transform::DifferenceHash($image);
        imagedestroy($image);
        return $hash;
    }

    static function SaveHash($id, $name, $hash)
    {
        Connection::execOperation("INSERT INTO PortfolioHashes (ItemID, Image, Hash) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE Hash = VALUES(Hash)",
            "isi", [intval($id), $name, $hash]);
    }

    // other images that look like this one, closest first
    static function FindDuplicates($hash, $id, $name)
    {
        $matches = Connection::execSelect("SELECT h.ItemID, h.Image, BIT_COUNT(h.Hash ^ ?) AS Distance, p.Name, p.Images
            FROM PortfolioHashes h
            JOIN Portfolio p ON p.ID = h.ItemID
            WHERE BIT_COUNT(h.Hash ^ ?) <= ? AND NOT (h.ItemID = ? AND h.Image = ?)
            ORDER BY Distance ASC
            LIMIT 3", "iiiis", [$hash, $hash, self::DUPLICATE_DISTANCE, intval($id), $name]);

        $duplicates = [];
        foreach ($matches as $match) {
            $images = json_decode($match['Images'], true);
            if (!is_array($images)) {
                continue;
            }

            // hash left over from an image that's been removed
            $index = array_search($match['Image'], $images, true);
            if ($index === false) {
                continue;
            }

            $duplicates[] = [
                "ID" => intval($match['ItemID']),
                "Name" => $match['Name'],
                "Url" => self::SlideUrls($match['ItemID'], $images)[$index],
                "Distance" => intval($match['Distance'])
            ];
        }
        return $duplicates;
    }

    // hashes freshly saved images, returns the ones that look like something that's already up
    static function HashNew($id, $names)
    {
        $found = [];
        foreach ($names as $name) {
            $hash = self::ImageHash($id, $name);
            if ($hash === null) {
                continue;
            }

            $matches = self::FindDuplicates($hash, $id, $name);
            self::SaveHash($id, $name, $hash);

            if (count($matches) > 0) {
                $found[] = [
                    "Image" => $name,
                    "Url" => "/img/portfolio/" . intval($id) . "/" . basename($name),
                    "Matches" => $matches
                ];
            }
        }
        return $found;
    }

    static function UploadNew($files, $post)
    {
        // mkdir is atomic, so parallel uploads in the same second just bump the id
        $id = time();
        while (true) {
            if (@mkdir(self::Folder($id))) {
                if (self::Get($id) == null) {
                    break;
                }
                rmdir(self::Folder($id));
            } else if (!file_exists(self::Folder($id))) {
                self::Error("Couldn't create the image folder");
                return;
            }
            $id++;
        }

        $names = self::SaveFiles($files, $id);
        if (count($names) == 0) {
            rmdir(self::Folder($id));
            self::Error("None of those files were images");
            return;
        }

        $name = trim($post['name'] ?? "");
        if ($name == "") {
            $name = "unset";
        }

        $key = self::UniqueKey(self::KeyFromName($name));

        $type = trim($post['type'] ?? "");
        if ($type == "") {
            $type = "branding";
        }

        $visible = intval($post['visible'] ?? 0);

        Connection::execOperation("INSERT INTO Portfolio (ID, `Key`, Images, Captions, Name, Content, Date, Link, Ratio, CoverWidth, CoverHeight, SimpleRatio, Type, Visible) 
        VALUES (?, ?, ?, '{}', ?, '', NOW(), NULL, '1:1', 0, 0, 0, ?, ?)", "issssi", [$id, $key, json_encode($names), $name, $type, $visible]);

        self::GenerateCover($id, $names[0]);

        $item = self::Get($id);
        $item['Duplicates'] = self::HashNew($id, $names);
        echo json_encode($item);
    }

    static function MediumPath($id, $name)
    {
        return self::Folder($id) . "/medium/" . pathinfo(basename($name), PATHINFO_FILENAME) . ".webp";
    }

    // webp if it's been made, older items might only have the png
    // ?v= busts cloudflare since the cover keeps the same name when it's regenerated
    static function CoverUrl($id, $size = "medium")
    {
        $url = "/img/portfolio/" . intval($id) . "/" . $size;
        $webp = self::Folder($id) . "/" . $size . ".webp";
        if (file_exists($webp)) {
            return $url . ".webp?v=" . filemtime($webp);
        }
        return $url . ".png";
    }

    // builds medium/<name>.webp for an extra image, the cover uses medium.webp instead
    static function GenerateMedium($id, $name)
    {
        if (str_starts_with($name, "http")) {
            return false;
        }

        $folder = self::Folder($id);
        $data = @file_get_contents($folder . "/" . basename($name));
        if ($data === false) {
            return false;
        }

        // svgs and other weird stuff land here, they just use the original
        $image = @imagecreatefromstring($data);
        if ($image === false) {
            return false;
        }

        if (imagesy($image) > imagesx($image) + 2) {
            // tall image!
            $medium = Transform::ResizeWebpStr($image, 900, "width", self::WEBP_QUALITY);
        } else {
            $medium = Transform::ResizeWebpStr($image, 600, "height", self::WEBP_QUALITY);
        }

        if (!is_dir($folder . "/medium")) {
            mkdir($folder . "/medium");
        }
        file_put_contents(self::MediumPath($id, $name), $medium);

        return true;
    }

    static function GenerateMissingMediums($id, $images)
    {
        foreach ($images as $index => $name) {
            if ($index == 0) {
                continue;
            }
            if (file_exists(self::MediumPath($id, $name))) {
                continue;
            }
            self::GenerateMedium($id, $name);
        }
    }

    // urls for every image, medium versions where we have them
    static function SlideUrls($id, $images)
    {
        $urls = [];
        if (!is_array($images)) {
            return $urls;
        }

        foreach ($images as $index => $name) {
            if (str_starts_with($name, "http")) {
                $urls[] = $name;
                continue;
            }
            if ($index == 0) {
                $urls[] = self::CoverUrl($id);
                continue;
            }
            if (file_exists(self::MediumPath($id, $name))) {
                $urls[] = "/img/portfolio/" . intval($id) . "/medium/" . pathinfo(basename($name), PATHINFO_FILENAME) . ".webp?v=" . filemtime(self::MediumPath($id, $name));
                continue;
            }
            $urls[] = "/img/portfolio/" . intval($id) . "/" . basename($name);
        }

        return $urls;
    }

    static function AddImages($files, $id)
    {
        $item = self::Get($id);
        if ($item == null) {
            self::Error("That item doesn't exist");
            return;
        }

        $images = json_decode($item['Images'], true);
        if (!is_array($images)) {
            $images = [];
        }

        $names = self::SaveFiles($files, $id, $images);
        if (count($names) == 0) {
            self::Error("None of those files were images");
            return;
        }

        $hadImages = count($images) > 0;
        foreach ($names as $name) {
            $images[] = $name;
        }

        Connection::execOperation("UPDATE Portfolio SET Images = ? WHERE ID = ?",
            "si", [json_encode($images), intval($id)]);

        if (!$hadImages) {
            self::GenerateCover($id, $images[0]);
        }
        self::GenerateMissingMediums($id, $images);

        $item = self::Get($id);
        $item['Duplicates'] = self::HashNew($id, $names);
        echo json_encode($item);
    }

    // takes the full new image list (reordered and/or with some removed) and drops captions for removed ones
    static function SetImages($id, $newImages)
    {
        $item = self::Get($id);
        if ($item == null) {
            self::Error("That item doesn't exist");
            return;
        }
        if (!is_array($newImages)) {
            self::Error("No image list given");
            return;
        }

        $images = json_decode($item['Images'], true);

        // only keep names that actually belong to this item
        $order = [];
        foreach ($newImages as $name) {
            if (!in_array($name, $images, true)) {
                continue;
            }
            if (in_array($name, $order, true)) {
                continue;
            }
            $order[] = $name;
        }

        if (count($order) == 0) {
            self::Error("An item needs at least one image");
            return;
        }

        $captions = self::CleanCaptions(self::GetCaptions($item), $order);

        foreach ($images as $name) {
            if (in_array($name, $order, true)) {
                continue;
            }
            if (str_starts_with($name, "http")) {
                continue;
            }
            Connection::execOperation("DELETE FROM PortfolioHashes WHERE ItemID = ? AND Image = ?", "is", [intval($id), $name]);
            self::Trash(self::Folder($id) . "/" . basename($name), intval($id) . "-" . basename($name));
            self::Trash(self::MediumPath($id, $name), intval($id) . "-medium-" . basename(self::MediumPath($id, $name)));
        }

        Connection::execOperation("UPDATE Portfolio SET Images = ?, Captions = ? WHERE ID = ?",
            "ssi", [json_encode($order), self::EncodeCaptions($captions), intval($id)]);

        if ($order[0] !== $images[0]) {
            self::GenerateCover($id, $order[0]);
        }
        // the old cover might be an extra image now
        self::GenerateMissingMediums($id, $order);

        echo json_encode(self::Get($id));
    }

    static function RegenerateCover($id)
    {
        $item = self::Get($id);
        if ($item == null) {
            self::Error("That item doesn't exist");
            return;
        }

        $images = json_decode($item['Images'], true);
        if (!self::GenerateCover($id, $images[0])) {
            self::Error("Couldn't read the cover image");
            return;
        }

        echo json_encode(self::Get($id));
    }

    // updates the same fields on one or more items
    static function SetFields($ids, $fields)
    {
        if (!is_array($ids) || count($ids) == 0) {
            self::Error("No items given");
            return;
        }
        if (!is_array($fields)) {
            self::Error("No fields given");
            return;
        }

        $sets = [];
        $types = "";
        $values = [];
        foreach ($fields as $key => $value) {
            if (!isset(self::EDITABLE_FIELDS[$key])) {
                continue;
            }

            if (in_array($key, self::SINGLE_FIELDS) && count($ids) > 1) {
                self::Error("$key can only be changed on one item at a time");
                return;
            }

            if ($key == "Link" && $value === "") {
                $value = null;
            }
            if ($key == "Visible") {
                $value = intval($value);
            }
            if ($key == "Key") {
                $value = self::KeyFromName($value);
                if (self::UniqueKey($value, $ids[0]) != $value) {
                    self::Error("Another item already uses the key \"$value\"");
                    return;
                }
            }
            if ($key == "Captions") {
                $item = self::Get($ids[0]);
                if ($item == null) {
                    self::Error("That item doesn't exist");
                    return;
                }
                $images = json_decode($item['Images'], true);
                $value = self::EncodeCaptions(self::CleanCaptions(json_decode($value, true), $images));
            }

            $sets[] = "`$key` = ?";
            $types .= self::EDITABLE_FIELDS[$key];
            $values[] = $value;
        }

        if (count($sets) == 0) {
            self::Error("Nothing to update");
            return;
        }

        $placeholders = implode(", ", array_fill(0, count($ids), "?"));
        foreach ($ids as $id) {
            $types .= "i";
            $values[] = intval($id);
        }

        Connection::execOperation("UPDATE Portfolio SET " . implode(", ", $sets) . " WHERE ID IN ($placeholders)", $types, $values);

        echo json_encode("OK");
    }

    static function Delete($ids)
    {
        if (!is_array($ids) || count($ids) == 0) {
            self::Error("No items given");
            return;
        }

        foreach ($ids as $id) {
            $id = intval($id);
            Connection::execOperation("DELETE FROM Portfolio WHERE ID = ?", "i", [$id]);
            Connection::execOperation("DELETE FROM PortfolioHashes WHERE ItemID = ?", "i", [$id]);
            self::Trash(self::Folder($id), (string)$id);
        }

        echo json_encode("OK");
    }
}
