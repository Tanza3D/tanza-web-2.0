<?php
$is_admin = false;
session_start();
if (isset($_SESSION['admin']) && $_SESSION['admin'] == true) $is_admin = true;
$router->get("/login", function () {
    header("Location: " . LOGIN_URL);
});
$router->get("/oauth", function () {
    $post = [
        'client_id' => CLIENT_ID,
        'client_secret' => CLIENT_SECRET,
        'code' => $_GET['code'],
        'grant_type' => 'authorization_code',
        'redirect_uri' => REDIRECT_URI
    ];
    $ch = curl_init(UNTONE_ID . '/api/oauth/token');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $post);
    $response = curl_exec($ch);
    $response = json_decode($response, true);
    $token = $response['access_token'];
    $headers = [
        'Authorization: Bearer ' . $token,
        'Content-Type: application/json'
    ];
    $curl = curl_init();
    curl_setopt($curl, CURLOPT_URL, UNTONE_ID . "/api/users/me");
    curl_setopt($curl, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($curl, CURLOPT_RETURNTRANSFER, TRUE);
    $response = json_decode(curl_exec($curl), true);
    //echo "is admin " . json_encode($response);
    if ($response['id'] == 1) $_SESSION['admin'] = 1;
    header("Location: /admin/portfolio");
});
if ($is_admin) {
    // multipart posts skip cors preflight, so make sure admin api calls come from this site
    $router->before("POST", "/admin/api/.*", function () {
        if (!isset($_SERVER['HTTP_ORIGIN'])) return;
        $origin = parse_url($_SERVER['HTTP_ORIGIN']);
        $originHost = ($origin['host'] ?? "") . (isset($origin['port']) ? ":" . $origin['port'] : "");
        if ($originHost !== $_SERVER['HTTP_HOST']) {
            header('HTTP/1.1 403 Forbidden');
            exit;
        }
    });
    $router->get("/admin", function () {
        header("Location: /admin/portfolio");
    });
    $router->get("/admin/gallery", function () {
        Page("gallery_admin");
    });
    $router->all("/admin/files", function () {
        Page("admin_files");
    });
    $router->get("/admin/portfolio", function () {
        Page("admin_portfolio");
    });
    $router->all("/admin/files", function () {
        Page("admin_files");
    });
    $router->get("/admin/portfolio/{id}", function ($id) {
        Page("admin_portfolio_edit", $id);
    });
    $router->get("/admin/covers", function () {
        Page("admin_covers");
    });
    $router->post("/admin/api/portfolio", function () {
        echo json_encode(\Database\Connection::execSimpleSelect("SELECT * FROM Portfolio ORDER BY Date DESC"));
    });
    $router->post("/admin/api/portfolio/upload", function () {
        \Data\Portfolio::UploadNew($_FILES, $_POST);
    });
    $router->post("/admin/api/portfolio/update/{id}", function ($id) {
        \Data\Portfolio::SetFields([$id], $_POST);
    });
    $router->post("/admin/api/portfolio/set", function () {
        \Data\Portfolio::SetFields($_POST['ids'] ?? [], $_POST['fields'] ?? []);
    });
    $router->post("/admin/api/portfolio/delete", function () {
        \Data\Portfolio::Delete($_POST['ids'] ?? []);
    });
    $router->post("/admin/api/portfolio/{id}/images/add", function ($id) {
        \Data\Portfolio::AddImages($_FILES, $id);
    });
    $router->post("/admin/api/portfolio/{id}/images/set", function ($id) {
        \Data\Portfolio::SetImages($id, $_POST['images'] ?? null);
    });
    $router->post("/admin/api/portfolio/{id}/cover", function ($id) {
        \Data\Portfolio::RegenerateCover($id);
    });
    $router->post("/admin/api/covers", function () {
        echo json_encode(\Data\Covers::GetForAdmin());
    });
    $router->post("/admin/api/covers/set", function () {
        \Data\Covers::SetHidden($_POST['link'] ?? "", ($_POST['hidden'] ?? false) == true);
    });
} else {
    $router->get("/admin(/.*)?", function () {
        header("Location: /login");
    });
}