<?php

declare(strict_types=1);

namespace EcoMining\Config;

use PDO;
use PDOException;
use RuntimeException;

final class Database
{
    private static ?PDO $instance = null;

    private function __construct()
    {
    }

    public static function getConnection(): PDO
    {
        if (self::$instance instanceof PDO) {
            return self::$instance;
        }

        $host = Env::get('DB_HOST');
        $port = Env::getInt('DB_PORT', 5432);
        $dbname = Env::get('DB_NAME');
        $user = Env::get('DB_USER');
        $password = Env::get('DB_PASS');

        if ($host === '' || $dbname === '' || $user === '' || $password === '') {
            error_log('[EcoMining DB] Credenciais de banco de dados ausentes nas variáveis de ambiente.');
            throw new RuntimeException('Serviço de banco de dados indisponível.', 500);
        }

        $dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s', $host, $port, $dbname);

        try {
            $pdo = new PDO($dsn, $user, $password, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            $pdo->exec("SET NAMES 'UTF8'");
            $pdo->exec("SET TIME ZONE 'America/Belem'");
            self::$instance = $pdo;

            return self::$instance;
        } catch (PDOException $e) {
            error_log('[EcoMining DB] ' . $e->getMessage());
            throw new RuntimeException('Falha ao conectar ao banco de dados.', 500);
        }
    }
}
