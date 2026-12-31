$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$target = [IO.Path]::GetFullPath("$PSScriptRoot\..\ui")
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
            $graphics.Clear([Drawing.Color]::FromArgb(157,122,250))
            $graphics.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
            $font = [Drawing.Font]::new('Arial', [single]($size*.57), [Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
            $fmt = [Drawing.StringFormat]::new()
            $fmt.Alignment=$fmt.LineAlignment=[Drawing.StringAlignment]::Center
            $graphics.DrawString("UC",$font,[Drawing.Brushes]::MidnightBlue,[Drawing.RectangleF]::new(0,0,$size,$size),$fmt)
            $font.Dispose()
            $fmt.Dispose()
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
} finally { $icon.Dispose() }
