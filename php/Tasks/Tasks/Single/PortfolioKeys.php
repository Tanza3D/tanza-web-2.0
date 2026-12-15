<?php

namespace Tasks\Tasks\Single;

use Data\Portfolio;
use Database\Connection;
use Tasks\Task;

// adds Key + Captions, gives every item a key, and moves the old markdown images out of Content into captions.
// safe to run more than once
class PortfolioKeys extends Task
{
    public function Run(): void
    {
        // cli has no document root, Portfolio::Folder needs it
        if (empty($_SERVER['DOCUMENT_ROOT'])) {
            $_SERVER['DOCUMENT_ROOT'] = dirname(__DIR__, 4);
        }

        $this->AddColumns();

        $items = Connection::execSimpleSelect("SELECT * FROM Portfolio ORDER BY Date ASC");
        $this->Backup($items);

        foreach ($items as $item) {
            $this->FixItem($item);
        }
    }

    function AddColumns()
    {
        $columns = Connection::execSimpleSelect("SHOW COLUMNS FROM Portfolio");
        $names = array_column($columns, "Field");

        if (!in_array("Key", $names)) {
            Connection::execSimpleOperation("ALTER TABLE Portfolio ADD COLUMN `Key` VARCHAR(100) NULL DEFAULT NULL AFTER ID, ADD UNIQUE INDEX Portfolio_Key (`Key`)");
            $this->Log("added Key");
        }
        if (!in_array("Captions", $names)) {
            Connection::execSimpleOperation("ALTER TABLE Portfolio ADD COLUMN Captions TEXT NULL DEFAULT NULL AFTER Images");
            $this->Log("added Captions");
        }
    }

    // old content goes in the trash folder in case the migration eats something it shouldn't
    function Backup($items)
    {
        $trash = $_SERVER['DOCUMENT_ROOT'] . "/img/portfolio/_trash";
        if (!is_dir($trash)) {
            mkdir($trash);
        }

        $backup = [];
        foreach ($items as $item) {
            $backup[$item['ID']] = [
                "Content" => $item['Content'],
                "Captions" => $item['Captions'] ?? null
            ];
        }

        $path = $trash . "/" . time() . "-content-backup.json";
        file_put_contents($path, json_encode($backup, JSON_PRETTY_PRINT));
        $this->Log("backup saved to $path");
    }

    function FixItem($item)
    {
        $id = intval($item['ID']);
        $images = json_decode($item['Images'], true);
        if (!is_array($images)) {
            $images = [];
        }

        $key = $item['Key'] ?? "";
        if ($key == "") {
            $key = Portfolio::UniqueKey(Portfolio::KeyFromName($item['Name']), $id);
        }

        $captions = Portfolio::GetCaptions($item);
        $content = str_replace("\r\n", "\n", $item['Content'] ?? "");

        // optional "### heading" line, then the image itself
        $content = preg_replace_callback('/(?:^###[ \t]*([^\n]*)\n)?!\[([^\]]*)\]\(\{IMAGE_(\w+)\}\)[ \t]*\n*/m', function ($match) use ($images, &$captions) {
            $index = $match[3];
            if (!ctype_digit($index) || !isset($images[intval($index)])) {
                return "";
            }
            $name = $images[intval($index)];

            $caption = trim($match[1] ?? "");
            if ($caption == "") {
                $caption = trim($match[2]);
            }
            // upload used to make these, they aren't real captions
            if (preg_match('/^image \d+$/i', $caption)) {
                $caption = "";
            }

            if ($caption != "" && !isset($captions[$name])) {
                $captions[$name] = $caption;
            }
            return "";
        }, $content);

        $content = preg_replace('/\n{3,}/', "\n\n", $content);
        $content = trim($content);

        $captions = Portfolio::CleanCaptions($captions, $images);

        Connection::execOperation("UPDATE Portfolio SET `Key` = ?, Captions = ?, Content = ? WHERE ID = ?",
            "sssi", [$key, Portfolio::EncodeCaptions($captions), $content, $id]);

        $this->Log("$id -> $key (" . count($captions) . " captions)");
        if (str_contains($content, "{IMAGE_")) {
            $this->Log("\033[33m$id still has {IMAGE_ in its content, check it by hand\033[0m");
        }
    }
}
