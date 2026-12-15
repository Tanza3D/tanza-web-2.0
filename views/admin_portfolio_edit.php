<?php
use Database\Connection;

$info = \Data\Portfolio::Get($vars);
if ($info == null) {
    $adminTitle = "Not found";
    include __DIR__ . "/partials/admin_header.php";
    ?>
    <div class="admin_page">
        <p class="pe-missing">There's no portfolio item with that id. <a href="/admin/portfolio">Back to the list</a></p>
    </div>
    <?php
    return;
}

$types = Connection::execSimpleSelect("SELECT DISTINCT Type FROM Portfolio WHERE Type IS NOT NULL AND Type != '' ORDER BY Type") ?? [];
$order = Connection::execSimpleSelect("SELECT ID, Name FROM Portfolio ORDER BY Date DESC") ?? [];

$adminTitle = 'Edit <strong>' . htmlspecialchars($info['Name']) . '</strong>';
include __DIR__ . "/partials/admin_header.php";

$jsonFlags = JSON_HEX_TAG | JSON_HEX_AMP;
?>
<script>
    const info = <?= json_encode($info, $jsonFlags) ?>;
    const portfolioTypes = <?= json_encode(array_column($types, "Type"), $jsonFlags) ?>;
    const portfolioOrder = <?= json_encode($order, $jsonFlags) ?>;
</script>
<div class="admin_page" id="portfolio-edit"></div>
