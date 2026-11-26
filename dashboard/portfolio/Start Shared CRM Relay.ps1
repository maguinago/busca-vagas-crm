$ErrorActionPreference = 'Stop'
$credentialPath = Join-Path $env:LOCALAPPDATA 'Job Search\Shared CRM\relay.txt'
$encryptedToken = Get-Content -LiteralPath $credentialPath -Raw
$token = [PSCredential]::new('relay', ($encryptedToken | ConvertTo-SecureString)).GetNetworkCredential().Password
$env:CRM_PORTFOLIO_ORIGIN = 'https://busca-vagas-crm.maguinago.workers.dev'
$env:CRM_PORTFOLIO_BRIDGE_PATH = '/__bridge/owner'
$env:CRM_RELAY_TOKEN = $token
try {
    & node (Join-Path $PSScriptRoot 'connect.mjs')
    exit $LASTEXITCODE
} finally {
    Remove-Item Env:CRM_RELAY_TOKEN, Env:CRM_PORTFOLIO_ORIGIN, Env:CRM_PORTFOLIO_BRIDGE_PATH -ErrorAction SilentlyContinue
}
