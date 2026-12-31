$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression.FileSystem
New-Item -ItemType Directory -Force runtime,build,ui/fonts | Out-Null
function Get-ArchiveContent($Url,$Name,$Destination,$Sha='') {
    $file = "$PSScriptRoot\build\$Name.zip"
    if (!(Test-Path $file)) { Invoke-WebRequest $Url -OutFile "$file.part"; Move-Item "$file.part" $file }
    if ($Sha -and (Get-FileHash $file).Hash -ne $Sha) { throw "Checksum mismatch $Name" }
    if (!(Test-Path "build/$Name.ok")) {
        [IO.Compression.ZipFile]::ExtractToDirectory($file,"$PSScriptRoot\$Destination")
        New-Item "build/$Name.ok" | Out-Null
    }
}
Get-ArchiveContent 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' python runtime
Set-Content runtime/python312._pth "python312.zip$([Environment]::NewLine).$([Environment]::NewLine)../src" -Encoding ASCII
foreach ($dep in 'minecraft-launcher-lib/8.0','requests/2.34.2','idna/3.22','urllib3/2.8.1','charset-normalizer/3.5.3','certifi/2026.11.20') {
    $wheel = (Invoke-RestMethod "https://pypi.org/pypi/$dep/json").urls | Where-Object filename -Like '*none-any.whl' | Select-Object -First 1
    Get-ArchiveContent $wheel.url $wheel.filename runtime $wheel.digests.sha256
}
Get-ArchiveContent 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg' wv build/web
Copy-Item 'build/web/lib/net462/Microsoft.Web.WebView2.Core.dll','build/web/lib/net462/Microsoft.Web.WebView2.WinForms.dll' .
Copy-Item build/web/LICENSE.txt WebView2-LICENSE.txt
Copy-Item build/web/NOTICE.txt WebView2-NOTICE.txt
Copy-Item 'build/web/runtimes/win-x64/native/WebView2Loader.dll' .
foreach($lang in 'cyrillic','latin') {
    foreach($font in 'russo-one','montserrat') {
        $weight = if ($font -eq 'russo-one') {400} else {700}
        $name = "$font-$lang-$weight-normal.woff2"
        Invoke-WebRequest "https://cdn.jsdelivr.net/npm/@fontsource/$font@5/files/$name" -OutFile "ui/fonts/$name"
    }
}
foreach($font in 'russo-one','montserrat') {
    Invoke-WebRequest "https://cdn.jsdelivr.net/npm/@fontsource/$font@5/LICENSE" -OutFile "ui/fonts/$font-LICENSE.txt"
}
