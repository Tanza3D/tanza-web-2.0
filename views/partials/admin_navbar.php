<?php
$adminPath = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

function adminNavLink(string $href, string $label, string $currentPath): string
{
    $active = str_starts_with($currentPath, $href);
    return '<a href="' . $href . '"' . ($active ? ' class="active"' : '') . '>' . $label . '</a>';
}
?>
<div class="admin_navbar">
    <a href="/admin/portfolio" class="admin_navbar-logo">
        <img src="/public/img/logo.svg" alt="Tanza">
        <span>Admin</span>
    </a>
    <nav class="admin_navbar-links">
        <?= adminNavLink('/admin/portfolio', 'Portfolio', $adminPath) ?>
        <?= adminNavLink('/admin/covers', 'Covers', $adminPath) ?>
        <?= adminNavLink('/admin/files', 'Auto-upload', $adminPath) ?>
    </nav>
    <a href="/" target="_blank" class="admin_navbar-site">View site <i class="iconoir-open-new-window"></i></a>
</div>
