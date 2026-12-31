$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$target = [IO.Path]::GetFullPath("$PSScriptRoot\..\ui")
$source = [Drawing.Image]::FromFile("$target\compass.png")
$icon = [IO.BinaryWriter]::new([IO.File]::Create("$target\app.ico"))
try {
    $sizes=16,32,48,64,256
    $icon.Write([uint16]0)
    $icon.Write([uint16]1)
    $icon.Write([uint16]$sizes.Length)
    $offset=6+16*$sizes.Length
    $images=@()
    foreach ($size in $sizes) {
        $bitmap = [Drawing.Bitmap]::new($size,$size)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $buf = [IO.MemoryStream]::new()
        try {
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $graphics.DrawImage($source,0,0,$size,$size)
            $bitmap.Save($buf,[Drawing.Imaging.ImageFormat]::Png)
            $images+=,($buf.ToArray())
            $icon.Write([byte]($size%256))
            $icon.Write([byte]($size%256))
            $icon.Write([uint16]0)
            $icon.Write([uint16]1)
            $icon.Write([uint16]32)
            $icon.Write([int]$buf.Length)
            $icon.Write([int]$offset)
            $offset+=$buf.Length
        } finally { $graphics.Dispose(); $bitmap.Dispose(); $buf.Dispose() }
    }
    foreach ($bytes in $images) { $icon.Write([byte[]]$bytes) }
} finally { $icon.Dispose(); $source.Dispose() }
