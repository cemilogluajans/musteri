<?php
declare(strict_types=1);

function e(?string $s): string
{
    return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function paragraphs(string $text): string
{
    $out = '';
    foreach (preg_split('/\n\s*\n/', trim($text)) ?: [] as $p) {
        $out .= '<p>' . nl2br(e(trim($p))) . '</p>';
    }
    return $out;
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="_csrf" value="' . e(csrf_token()) . '">';
}

function csrf_ok(): bool
{
    $t = $_POST['_csrf'] ?? '';
    return is_string($t) && !empty($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $t);
}

function flash(?string $msg = null, string $type = 'ok'): ?array
{
    if ($msg !== null) {
        $_SESSION['flash'] = ['msg' => $msg, 'type' => $type];
        return null;
    }
    $f = $_SESSION['flash'] ?? null;
    unset($_SESSION['flash']);
    return $f;
}

function redirect(string $to): never
{
    header('Location: ' . $to, true, 303);
    exit;
}

function client_ip(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 64);
}

/** True when this IP made at least $max attempts of $kind in the last $window seconds. */
function too_many(string $kind, int $max, int $window): bool
{
    $pdo = db();
    $pdo->prepare('DELETE FROM attempts WHERE at < ?')->execute([time() - 86400]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM attempts WHERE ip = ? AND kind = ? AND at > ?');
    $st->execute([client_ip(), $kind, time() - $window]);
    return (int) $st->fetchColumn() >= $max;
}

function record_attempt(string $kind): void
{
    db()->prepare('INSERT INTO attempts (ip, kind, at) VALUES (?, ?, ?)')->execute([client_ip(), $kind, time()]);
}

function wa_link(?string $text = null): string
{
    $num = preg_replace('/\D/', '', setting('whatsapp'));
    $text ??= setting('whatsapp_text');
    return 'https://wa.me/' . $num . ($text !== '' ? '?text=' . rawurlencode($text) : '');
}

function icon(string $name): string
{
    $paths = [
        'web' => '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 8h18M8 21h8M12 18v3"/>',
        'ads' => '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
        'seo' => '<path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
        'social' => '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>',
        'brand' => '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
        'ai' => '<rect x="5" y="7" width="14" height="12" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9.5 16h5"/>',
        'chart' => '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
        'shop' => '<path d="M4 7h16l-1.5 12h-13L4 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    ];
    $d = $paths[$name] ?? $paths['web'];
    return '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . $d . '</svg>';
}

function icon_names(): array
{
    return ['web' => 'Web', 'ads' => 'Reklam', 'seo' => 'Harita / SEO', 'social' => 'Sosyal medya', 'brand' => 'Kimlik', 'ai' => 'Yapay zekâ', 'chart' => 'Grafik', 'shop' => 'E-ticaret'];
}

/** Returns a safe iframe src for a pasted Google Maps / OpenStreetMap embed code or URL, or '' if not allowed. */
function map_embed_src(string $raw): string
{
    $raw = trim(html_entity_decode($raw, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    if ($raw === '') {
        return '';
    }
    if (preg_match('/src\s*=\s*["\']([^"\']+)["\']/i', $raw, $m)) {
        $raw = $m[1];
    }
    $u = parse_url($raw);
    if (($u['scheme'] ?? '') !== 'https') {
        return '';
    }
    $host = strtolower($u['host'] ?? '');
    $path = $u['path'] ?? '';
    $ok = (in_array($host, ['www.google.com', 'maps.google.com', 'google.com'], true) && str_starts_with($path, '/maps/embed'))
        || ($host === 'www.openstreetmap.org' && str_starts_with($path, '/export/embed'));
    return $ok ? $raw : '';
}
