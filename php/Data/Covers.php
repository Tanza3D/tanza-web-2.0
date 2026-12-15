<?php

namespace Data;

use Database\Connection;
use Database\Memcache;

// cover art pulled in from untone music
class Covers
{
    const API_URL = "https://untonemusic.com/api/tanzacovers";

    static function GetAll()
    {
        $covers = Memcache::get("covers");

        if ($covers == null) {
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, self::API_URL);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            $covers = curl_exec($ch);
            curl_close($ch);

            // "Any time the constant 86400 appears in your code, there is a good chance you're doing something that's not quite right."
            // sincerely go fuck yourself
            Memcache::set("covers", $covers, 86400);
        }

        $covers = json_decode($covers, true);
        if (!is_array($covers)) {
            return [];
        }
        return $covers;
    }

    // every cover comes back with id -1, so the release link is what we go by
    static function HiddenLinks()
    {
        $rows = Connection::execSimpleSelect("SELECT Link FROM HiddenCovers");
        if ($rows == null) {
            return [];
        }
        return array_column($rows, "Link");
    }

    static function GetVisible()
    {
        $hidden = self::HiddenLinks();
        $visible = [];
        foreach (self::GetAll() as $cover) {
            if (in_array($cover['Link'], $hidden)) {
                continue;
            }
            $visible[] = $cover;
        }
        return $visible;
    }

    static function GetForAdmin()
    {
        $hidden = self::HiddenLinks();
        $covers = self::GetAll();
        foreach ($covers as &$cover) {
            $cover['Hidden'] = in_array($cover['Link'], $hidden);
        }
        return $covers;
    }

    static function SetHidden($link, $hidden)
    {
        if (!is_string($link) || $link == "") {
            echo json_encode(["error" => "No link given"]);
            return;
        }

        if ($hidden) {
            Connection::execOperation("INSERT IGNORE INTO HiddenCovers (Link) VALUES (?)", "s", [$link]);
        } else {
            Connection::execOperation("DELETE FROM HiddenCovers WHERE Link = ?", "s", [$link]);
        }
        echo json_encode(["ok" => true]);
    }
}
