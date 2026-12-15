<?php

namespace Tasks\Tasks\Single;

use Data\Portfolio;
use Database\Connection;
use Tasks\Task;

// makes the table the duplicate check uses and hashes every image that's already up.
// safe to run more than once
class HashImages extends Task
{
    public function Run(): void
    {
        // cli has no document root, Portfolio::Folder needs it
        if (empty($_SERVER['DOCUMENT_ROOT'])) {
            $_SERVER['DOCUMENT_ROOT'] = dirname(__DIR__, 4);
        }
        ini_set("memory_limit", "1G");

        Connection::execSimpleOperation("CREATE TABLE IF NOT EXISTS PortfolioHashes (
            ItemID INT NOT NULL,
            Image VARCHAR(255) NOT NULL,
            Hash BIGINT NOT NULL,
            PRIMARY KEY (ItemID, Image)
        )");

        $items = Connection::execSimpleSelect("SELECT ID, Images FROM Portfolio");
        foreach ($items as $item) {
            $images = json_decode($item['Images'], true);
            if (!is_array($images)) {
                continue;
            }

            foreach ($images as $name) {
                $hash = Portfolio::ImageHash($item['ID'], $name);
                if ($hash === null) {
                    $this->Log("{$item['ID']}/{$name} skipped");
                    continue;
                }

                Portfolio::SaveHash($item['ID'], $name, $hash);
                $this->Log("{$item['ID']}/{$name}");
            }
        }
    }
}
