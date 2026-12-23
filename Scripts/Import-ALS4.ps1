# Only install the team's verified asset files, never code, executables or settings.
function Import-WhiteboxALS([string]$Root, [string]$Archive) {
    $plugin = "$Root\Plugins\LiveLayout"
    $assets = "$plugin\Content\ALS4"
    if (!$Archive) { $Archive = $env:WHITEBOX_ALS4_ZIP }
    if (!$Archive) {
        foreach ($name in @('LiveLayout-0.5.6-UE5.9.0-61469031-Source.zip','LiveLayout-0.5.6-UE5.9.0-61469031-Win64.zip')) {
            if (Test-Path -LiteralPath "$Root\$name" -PathType Leaf) { $Archive = "$Root\$name"; break }
        }
    }
    if (!$Archive -and !(Test-Path -LiteralPath $assets)) {
        Write-Host 'Character: built-in whitebox runner or compatible project ALS 4'
        return
    }
    $manifest = Get-Content -LiteralPath "$Root\Scripts\ALS4.files.json" -Raw -Encoding UTF8 | ConvertFrom-Json
    $files = @($manifest.PSObject.Properties)
    if ($files.Count -ne 44) { throw 'Unexpected ALS 4 manifest. Check Scripts/ALS4.files.json.' }
    if (Test-Path -LiteralPath $assets) {
        foreach ($file in $files) {
            $path = Join-Path $plugin $file.Name
            if (!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-FileHash -LiteralPath $path).Hash -ne $file.Value) {
                throw 'Existing LiveLayout/Content/ALS4 does not match this release. Please back it up and move it aside first.'
            }
        }
        Write-Host 'Character: 44 verified local ALS 4 assets'
        return
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead((Get-Item -LiteralPath $Archive).FullName)
    $stage = Join-Path "$Root\Saved\Temp" ("Assets-" + [guid]::NewGuid().ToString('N'))
    try {
        foreach ($file in $files) {
            $rel = $file.Name
            if ($rel -notmatch '^Content/ALS4/[\w/-]+\.uasset$') { throw 'Unexpected path in ALS 4 manifest.' }
            $entry = $zip.GetEntry("LiveLayout/$rel")
            if (!$entry) { $entry = $zip.GetEntry("Plugins/LiveLayout/$rel") }
            if (!$entry -or $entry.Length -gt 32MB) { throw "Missing or oversized asset $rel" }
            $path = Join-Path $stage $rel
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$path,$false)
            if ((Get-FileHash -LiteralPath $path).Hash -ne $file.Value) { throw "Wrong asset version for $rel" }
        }
        [IO.Directory]::CreateDirectory("$plugin\Content") | Out-Null
        [IO.Directory]::Move("$stage\Content\ALS4",$assets)
        Write-Host 'Character: installed 44 verified local ALS 4 assets'
    } finally { $zip.Dispose() }
}
