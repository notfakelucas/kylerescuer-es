<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Método no permitido']);
    exit;
}

$clientId     = getenv('WAYMBESP_CLIENT_ID');
$clientSecret = getenv('WAYMBESP_CLIENT_SECRET');

if (!$clientId || !$clientSecret) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Error de configuración del servidor.']);
    exit;
}

$raw  = file_get_contents('php://input');
$body = json_decode($raw, true) ?: [];

$amount  = isset($body['amount']) ? floatval($body['amount']) : null;
$name    = isset($body['name'])   ? trim($body['name'])       : 'Donante';
$monthly = !empty($body['monthly']) && $body['monthly'] !== 'false';

if (!$amount || $amount <= 0) {
    echo json_encode(['success' => false, 'message' => 'Importe no válido.']);
    exit;
}

$cleanAmount = round($amount, 2);
$externalId  = 'kyle-es-' . time() . '-' . substr(md5(uniqid()), 0, 5);

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host   = $_SERVER['HTTP_HOST'] ?? 'donate.kylerescuer.org';
$origin = $scheme . '://' . $host;

$payload = json_encode([
    'amount'      => $cleanAmount,
    'currency'    => 'EUR',
    'external_id' => $externalId,
    'description' => $monthly ? 'Kyle Rescuer - Donación mensual' : 'Donación Kyle Rescuer',
    'name'        => $name ?: 'Donante',
    'webhook_url' => $origin . '/api/webhook',
]);

$ch = curl_init('https://waymbesp.com/api/cashin');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST           => true,
    CURLOPT_POSTFIELDS     => $payload,
    CURLOPT_HTTPHEADER     => [
        'Content-Type: application/json',
        'Accept: application/json',
        'X-Client-Id: ' . $clientId,
        'X-Client-Secret: ' . $clientSecret,
    ],
    CURLOPT_TIMEOUT => 20,
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$data = json_decode($response, true);

if ($httpCode >= 200 && $httpCode < 300 && (!isset($data['ok']) || $data['ok'] !== false)) {
    echo json_encode([
        'success'     => true,
        'clabe'       => $data['clabe'] ?? '',
        'reference'   => $data['reference'] ?? $data['request_number'] ?? '',
        'bank_name'   => $data['bank_name'] ?? '',
        'beneficiary' => $data['beneficiary'] ?? 'Kyle Rescuer',
        'amount'      => $data['amount'] ?? $cleanAmount,
    ]);
} else {
    $msg = $data['message'] ?? $data['error_code'] ?? 'Error al procesar el pago.';
    echo json_encode(['success' => false, 'message' => $msg]);
}
