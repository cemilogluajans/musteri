<?php
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    global $config;
    if ($pdo) {
        return $pdo;
    }
    if (!is_dir(DATA_DIR)) {
        mkdir(DATA_DIR, 0750, true);
    }
    $fresh = !is_file($config['db_path']);
    $pdo = new PDO('sqlite:' . $config['db_path'], null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA journal_mode = WAL');
    require_once __DIR__ . '/schema.php';
    migrate($pdo);
    if ($fresh) {
        seed($pdo);
    }
    if ($pdo->query("SELECT value FROM settings WHERE key = 'seed_v2'")->fetchColumn() === false) {
        seed_v2($pdo);
    }
    if ($pdo->query("SELECT value FROM settings WHERE key = 'seed_v3'")->fetchColumn() === false) {
        seed_v3($pdo);
    }
    return $pdo;
}

/** @return array<string,string> */
function settings(): array
{
    static $cache = null;
    if ($cache === null) {
        $cache = [];
        foreach (db()->query('SELECT key, value FROM settings') as $row) {
            $cache[$row['key']] = $row['value'];
        }
    }
    return $cache;
}

function setting(string $key, string $default = ''): string
{
    return settings()[$key] ?? $default;
}

function save_setting(string $key, string $value): void
{
    $st = db()->prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    $st->execute([$key, $value]);
}

/** @return list<array<string,mixed>> */
function rows(string $table, bool $onlyActive = true): array
{
    $allowed = ['services', 'packages', 'works', 'faqs', 'team', 'refs', 'posts'];
    if (!in_array($table, $allowed, true)) {
        throw new InvalidArgumentException('table');
    }
    $where = $onlyActive ? 'WHERE active = 1' : '';
    return db()->query("SELECT * FROM {$table} {$where} ORDER BY sort, id")->fetchAll();
}
