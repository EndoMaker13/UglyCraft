Set-Location $PSScriptRoot
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /win32icon:ui\app.ico /out:UglyCraft.exe /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll /r:System.Web.Extensions.dll src\Launcher.cs
if ($LASTEXITCODE) {throw 'Build failed'}

