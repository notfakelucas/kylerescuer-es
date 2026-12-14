<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers', 'Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method not allowed']);
    exit;
}

$clientId     = getenv('WAYMBESP_CLIENT_ID');
$clientSecret = getenv('WAYMBESP_CLIENT_SECRET');

if (!$clientId || !$clientSecret) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Server configuration error.']);
    exit;
}

$raw  = file_get_contents('php://input');
$body = json_decode($raw, true) ?: [];

$amount  = isset($body['amount']) ? floatval($body['amount']) : null;
$name    = isset($body['name'])   ? trim($body['name'])       : 'Donor';
$monthly = !empty($body['monthly']) && $body['monthly'] !== 'false';

if (!$amount || $amount <= 0) {
    echo json_encode(['success' => false, 'message' => 'Invalid amount.']);
    exit;
}

$cleanAmount = round($amount, 2);
$externalId  = 'kyle-es-' . time() . '-' . substr(md5(uniqid()), 0, 5);

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host   = $_SERVER['HTTP_HOST'] ?? 'donate.kylerescuer.org';
$origin = $scheme . '://' . $host;

$payload = json_encode([
    'amount'      => $cleanAmount,
    'currency'    => 'USD',
    'external_id' => $externalId,
    'description' => $monthly ? 'Kyle Rescuer - Monthly Donation' : 'Kyle Rescuer Donation',
    'name'        => $name ?: 'Donor',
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
    $clabe       = $data['clabe'] ?? '';
    $reference   = $data['reference'] ?? $data['request_number'] ?? '';
    $bankName    = $data['bank_name'] ?? 'STP';
    $beneficiary = $data['beneficiary'] ?? 'Kyle Rescuer';
    $finalAmount = $data['amount'] ?? $cleanAmount;

    $qs = http_build_query([
        'clabe'       => $clabe,
        'reference'   => $reference,
        'bank'        => $bankName,
        'beneficiary' => $beneficiary,
        'amount'      => $finalAmount,
    ]);
    $redirectUrl = $origin . '/thank-you/?' . $qs;

    echo json_encode([
        'success'     => true,
        'url'         => $redirectUrl,
        'redirectUrl' => $redirectUrl,
        'clabe'       => $clabe,
        'reference'   => $reference,
        'bank_name'   => $bankName,
        'beneficiary' => $beneficiary,
        'amount'      => $finalAmount,
    ]);
} else {
    $msg = $data['message'] ?? $data['error_code'] ?? 'Error processing payment.';
    echo json_encode(['success' => false, 'message' => $msg]);
}
