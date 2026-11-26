param([string]$OutputDirectory = (Join-Path $PSScriptRoot 'bin'))

$ErrorActionPreference = 'Stop'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The Windows .NET Framework C# compiler is required to build the window state helper.'
}

[void][System.IO.Directory]::CreateDirectory($OutputDirectory)
$source = Join-Path $PSScriptRoot 'WindowState.cs'
$output = Join-Path $OutputDirectory 'window-state.exe'

& $compiler /nologo /target:exe /optimize+ "/out:$output" $source
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$captureSource = Join-Path $PSScriptRoot 'WindowCapture.cs'
$captureOutput = Join-Path $OutputDirectory 'window-capture.exe'
& $compiler /nologo /target:exe /main:WindowCapture /optimize+ /reference:System.Drawing.dll "/out:$captureOutput" $source $captureSource
exit $LASTEXITCODE
