<?php

declare(strict_types=1);

namespace EcoMining\Config;

use InvalidArgumentException;

/**
 * Utilitario HTTP para entrada JSON, respostas padronizadas REST e cabecalhos seguros.
 */
final class HttpResponse
{
    public static function json(mixed $payload, int $statusCode = 200): never
    {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate');
        header('X-Content-Type-Options: nosniff');

        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function error(string $mensagem, int $statusCode = 400, array $detalhes = []): never
    {
        $body = [
            'erro' => true,
            'mensagem' => $mensagem,
        ];
        if ($detalhes !== []) {
            $body['detalhes'] = $detalhes;
        }
        self::json($body, $statusCode);
    }

    public static function readJsonBody(bool $allowEmpty = false): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            if ($allowEmpty) {
                return [];
            }
            throw new InvalidArgumentException('Corpo da requisição JSON vazio.');
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new InvalidArgumentException('Formato JSON inválido no corpo da requisição.');
        }

        return $decoded;
    }

    public static function clientIp(): string
    {
        $ip = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $parts = explode(',', (string) $ip);
        return substr(trim($parts[0]), 0, 45);
    }
}
