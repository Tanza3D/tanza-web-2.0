<?php

namespace Tasks\Tasks\Single;

use Data\Portfolio;
use Database\Connection;
use Tasks\Task;

// makes webp versions of every cover and extra image, old pngs are left alone
class UseWebp extends Task
{
    public function Run(): void
    {
        // cli has no document root, Portfolio::Folder needs it
        if (empty($_SERVER['DOCUMENT_ROOT'])) {
            $_SERVER['DOCUMENT_ROOT'] = dirname(__DIR__, 4);
        }
        ini_set("memory_limit", "1G");

        $items = Connection::execSimpleSelect("SELECT ID, Images FROM Portfolio");
        foreach ($items as $item) {
            $images = json_decode($item['Images'], true);
            if (!is_array($images) || count($images) == 0) {
                continue;
            }

            if (Portfolio::GenerateCover($item['ID'], $images[0])) {
                $this->Log("{$item['ID']} cover");
            } else {
                $this->Log("{$item['ID']} cover skipped");
            }

            foreach ($images as $index => $name) {
                if ($index == 0) {
                    continue;
                }

                if (Portfolio::GenerateMedium($item['ID'], $name)) {
                    $this->Log("{$item['ID']}/{$name}");
                } else {
                    $this->Log("{$item['ID']}/{$name} skipped");
                }
            }
        }
    }
}
