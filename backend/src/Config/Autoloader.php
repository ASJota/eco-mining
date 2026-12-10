<?php

declare(strict_types=1);

namespace EcoMining\Config;

/**
 * Autoloader PSR-4 nativo para o namespace EcoMining\ -> backend/src/
 */
final class Autoloader
{
    private static bool $registered = false;

    public static function register(): void
    {
        if (self::$registered) {
            return;
        }

        spl_autoload_register(static function (string $class): void {
            $prefix = 'EcoMining\\';
            $baseDir = dirname(__DIR__) . DIRECTORY_SEPARATOR;

            if (!str_starts_with($class, $prefix)) {
                return;
            }

            $relativeClass = substr($class, strlen($prefix));
            $file = $baseDir . str_replace('\\', DIRECTORY_SEPARATOR, $relativeClass) . '.php';

            if (is_file($file)) {
                require_once $file;
            }
        });

        self::$registered = true;
    }
}
