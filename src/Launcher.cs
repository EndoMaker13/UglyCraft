using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

[assembly: System.Reflection.AssemblyFileVersion("1.8.1.0")]
[assembly: System.Reflection.AssemblyProduct("UglyCraft")]

class Launcher : Form {
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern void SHChangeNotify(int change, uint flags, string path, IntPtr unused);
    readonly WebView2 panel = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Process worker = new Process();
    bool started, fullscreen, wasMaximized;
    Rectangle beforeFullscreen;
    void UpdateCorners() {
        if (fullscreen || WindowState!=FormWindowState.Normal) { Region=null; return; }
        using (var shape=new System.Drawing.Drawing2D.GraphicsPath()) {
            int d=32;
            shape.AddArc(0,0,d,d,180,90);
            shape.AddArc(Width-d,0,d,d,270,90);
            shape.AddArc(Width-d,Height-d,d,d,0,90);
            shape.AddArc(0,Height-d,d,d,90,90);
            shape.CloseFigure();
            Region=new Region(shape);
        }
    }
    void ToggleFullscreen() {
        if (!fullscreen) {
            var screen=Screen.FromControl(this);
            wasMaximized=WindowState==FormWindowState.Maximized;
            beforeFullscreen=wasMaximized?RestoreBounds:Bounds;
            fullscreen=true;
            WindowState=FormWindowState.Normal;
            Bounds=screen.Bounds;
        } else {
            fullscreen=false;
            Bounds=beforeFullscreen;
            if(wasMaximized) WindowState=FormWindowState.Maximized;
        }
        UpdateCorners();
        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {eventName="fullscreen",enabled=fullscreen}));
    }
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    const string page = "https://uglycraft.local/index.html";

    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new Launcher());
    }
    Launcher() {
        Text = "UglyCraft";
        // Read directly from the executable, independent of Explorer's icon cache.
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        SHChangeNotify(0x2000, 0x0005, Application.ExecutablePath, IntPtr.Zero);
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(800,520);
        Size = new Size(Math.Min(1280, Screen.PrimaryScreen.WorkingArea.Width),
                        Math.Min(800, Screen.PrimaryScreen.WorkingArea.Height));
        MaximizedBounds = Screen.PrimaryScreen.WorkingArea;
        panel.Dock = DockStyle.Fill;
        BackColor = panel.DefaultBackgroundColor = Color.FromArgb(25,19,40);
        Controls.Add(panel);
        SizeChanged+=delegate{UpdateCorners();};
        UpdateCorners();
        Shown += async delegate {
            try {
                var appDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"UglyCraft");
                Directory.CreateDirectory(appDir);
#if TEST
                appDir=Path.Combine(root,"build","test");
                Directory.CreateDirectory(appDir);
#endif
                worker.StartInfo = new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),"-u -X utf8 \""+Path.Combine(root,"src","main.py")+"\"") {
                    WorkingDirectory=appDir, CreateNoWindow=true, UseShellExecute=false,
                    RedirectStandardInput=true, RedirectStandardOutput=true, StandardOutputEncoding=Encoding.UTF8
                };
                worker.OutputDataReceived += (s,e) => {
                    if (e.Data!=null && e.Data.StartsWith("{") && !IsDisposed)
                        BeginInvoke((Action)(()=> {if (panel.CoreWebView2!=null) panel.CoreWebView2.PostWebMessageAsJson(e.Data);}));
                };
                started=worker.Start();
                worker.BeginOutputReadLine();
                var environment = await CoreWebView2Environment.CreateAsync(null,Path.Combine(appDir,"web"));
                await panel.EnsureCoreWebView2Async(environment);
                var web=panel.CoreWebView2;
                web.Settings.AreDefaultContextMenusEnabled=false;
                web.Settings.IsZoomControlEnabled=false;
                web.Settings.IsNonClientRegionSupportEnabled=true;
                web.Settings.AreDevToolsEnabled=false;
                web.Settings.AreBrowserAcceleratorKeysEnabled=false;
                web.SetVirtualHostNameToFolderMapping("uglycraft.local",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
                web.NavigationStarting += (s,e)=>{ e.Cancel=e.Uri!=page; };
                web.NewWindowRequested += (s,e)=>{e.Handled=true;};
                web.WebMessageReceived += Message;
#if TEST
                web.NavigationCompleted += async delegate {
                    await System.Threading.Tasks.Task.Delay(650);
                    foreach(var line in File.ReadAllLines(Path.Combine(root,"build","checks.txt"))) {
                        if(line.StartsWith("size ")) {
                            var parts=line.Split(' ');
                            Size=new Size(int.Parse(parts[1]),int.Parse(parts[2]));
                        } else if(line.StartsWith("snap ")) {
                            await System.Threading.Tasks.Task.Delay(550);
                            using(var file=File.Create(Path.Combine(root,"build",line.Substring(5)+".png")))
                                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                        } else if(line.StartsWith("wait ")) {
                            await System.Threading.Tasks.Task.Delay(int.Parse(line.Substring(5)));
                        } else {
                            var result=await web.ExecuteScriptAsync(line);
                            File.AppendAllText(Path.Combine(root,"build","check.log"),result+"\n");
                        }
                    }
                    Close();
                };
#endif
                web.Navigate(page);
            } catch(Exception e) { MessageBox.Show(e.Message,Text); Close(); }
        };
        FormClosed += delegate { if (started && !worker.HasExited) worker.StandardInput.Close(); };
    }
    // DEVMODEW reports physical pixels even when desktop scaling is enabled.
    [StructLayout(LayoutKind.Explicit, Size=220)]
    struct DisplayMode {
        [FieldOffset(68)] public ushort size;
        [FieldOffset(172)] public int width;
        [FieldOffset(176)] public int height;
    }
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool EnumDisplaySettings(string device, int mode, ref DisplayMode info);
    Size DisplaySize() {
        var screen=Screen.FromControl(this);
        var mode=new DisplayMode { size=(ushort)Marshal.SizeOf(typeof(DisplayMode)) };
        if (EnumDisplaySettings(screen.DeviceName,-1,ref mode) && mode.width>0 && mode.height>0)
            return new Size(mode.width,mode.height);
        return screen.Bounds.Size;
    }
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr handle);
    void LocalCompass(string png) {
        try {
            if(png.Length>90000 || !png.StartsWith("data:image/png;base64,")) return;
            using(var stream=new MemoryStream(Convert.FromBase64String(png.Substring(22))))
            using(var img=new Bitmap(stream)) {
                if(img.Width!=16 || img.Height!=16) return;
                using(var scaled=new Bitmap(64,64))
                using(var g=Graphics.FromImage(scaled)) {
                    g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                    g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.Half;
                    g.DrawImage(img,0,0,64,64);
                    var handle=scaled.GetHicon();
                    try { Icon=(Icon)Icon.FromHandle(handle).Clone(); }
                    finally { DestroyIcon(handle); }
                }
            }
        } catch(ArgumentException) {} catch(FormatException) {}
    }
    static bool NameTarget(string url) {
        Uri u;
        return Uri.TryCreate(url,UriKind.Absolute,out u) && u.Scheme=="https" &&
            (u.Host=="namemc.com" || u.Host.EndsWith(".namemc.com",StringComparison.OrdinalIgnoreCase));
    }
    void BrowseTextures(bool cape, object request) {
        string start="https://namemc.com/"+(cape?"capes":"minecraft-skins");
        var window=new Form {Text="NameMC · UglyCraft",StartPosition=FormStartPosition.CenterParent,
            Size=new Size(Math.Min(1110,Width),Math.Min(800,Height)),MinimumSize=new Size(650,430),
            Icon=Icon,BackColor=Color.FromArgb(35,31,53)};
        var site=new WebView2 {Dock=DockStyle.Fill};
        var bar=new FlowLayoutPanel {Dock=DockStyle.Top,Height=50,Padding=new Padding(5)};
        var back=new Button {Text="‹ Назад",Width=80,Height=32,BackColor=Color.Lavender};
        var open=new Button {Text="В браузере",Width=108,Height=32,BackColor=Color.Lavender};
        var add=new Button {Text="Выберите "+(cape?"плащ":"скин"),Width=200,Height=32,Enabled=false,BackColor=Color.MediumPurple};
        bar.Controls.AddRange(new Control[]{back,open,add});
        window.Controls.Add(site);window.Controls.Add(bar);
        string selected="";
        window.FormClosed+=delegate{
            if(!IsDisposed)panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=request,result=selected}));
        };
        window.Shown+=async delegate{
            try {
                await site.EnsureCoreWebView2Async(panel.CoreWebView2.Environment);
                var web=site.CoreWebView2;
                web.Settings.IsWebMessageEnabled=false;
                web.Settings.AreHostObjectsAllowed=false;
                web.NavigationStarting+=(s,e)=>{ e.Cancel=!NameTarget(e.Uri); };
                web.NewWindowRequested+=(s,e)=>{e.Handled=true;if(NameTarget(e.Uri))web.Navigate(e.Uri);};
                web.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
                web.SourceChanged+=delegate{
                    bool valid=NameTarget(web.Source) && System.Text.RegularExpressions.Regex.IsMatch(
                        new Uri(web.Source).AbsolutePath,"^/"+(cape?"cape":"skin")+"/[0-9a-fA-F]{16}/?$");
                    add.Enabled=valid;
                    add.Text=valid?"Примерить в UglyCraft":"Выберите "+(cape?"плащ":"скин");
                };
                add.Click+=delegate {selected=web.Source;window.Close();};
                back.Click+=delegate {if(web.CanGoBack)web.GoBack();else web.Navigate(start);};
                open.Click+=delegate {Process.Start(NameTarget(web.Source)?web.Source:start);};
                web.Navigate(start);
            } catch(Exception) { if(!window.IsDisposed)window.Close(); }
        };
        using(window)window.ShowDialog(this);
    }
    void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (e.Source!=page) return;
        var data=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(e.WebMessageAsJson);
        string op=(string)data["op"];
        switch(op) {
            case "github": Process.Start("https://github.com/EndoMaker13/UglyCraft"); return;
            case "compass": LocalCompass((string)data["png"]); return;
            case "nameBrowser": BeginInvoke((Action)(()=>BrowseTextures((string)data["kind"]=="cape",data["id"]))); return;
            case "nameExternal": Process.Start((string)data["kind"]=="cape"?"https://namemc.com/capes":"https://namemc.com/minecraft-skins"); return;
            case "display":
                var size=DisplaySize();
                panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],result=new {width=size.Width,height=size.Height}}));
                return;
            case "prismSite": Process.Start("https://prismlauncher.org/download/windows/"); return;
            case "playPrism":
            case "play":
                var display=DisplaySize();
                var settings=(System.Collections.Generic.Dictionary<string,object>)data["settings"];
                if(!settings.ContainsKey("customSize") || !true.Equals(settings["customSize"])) {
                    settings["width"]=display.Width;
                    settings["height"]=display.Height;
                }
                break;
            case "exit": Close(); return;
            case "mini": WindowState=FormWindowState.Minimized; return;
            case "fullscreen": ToggleFullscreen(); return;
            case "maxi":
                if(fullscreen) { ToggleFullscreen(); return; }
                MaximizedBounds=Screen.FromControl(this).WorkingArea;
                WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;
                return;
            case "import":
            case "export":
            case "choosePrism":
            case "java":
                using (FileDialog dialog=op=="export"?(FileDialog)new SaveFileDialog():new OpenFileDialog()) {
                    dialog.Filter = op=="choosePrism"?"Prism Launcher|prismlauncher.exe":op=="java"?"Java|java.exe;javaw.exe":op=="export"?"UglyCraft (*.zip)|*.zip":"Modrinth, CurseForge, FTB, UglyCraft|*.mrpack;*.zip;*.json";
                    if (op=="export") dialog.FileName="UglyCraft.zip";
                    bool ok=dialog.ShowDialog(this)==DialogResult.OK;
                    if(!ok || op=="java"){
                        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id=data["id"], result=ok?dialog.FileName:"" }));
                        return;
                    }
                    data["path"]=dialog.FileName;
                }
                break;
            case "folderImport":
                using(var dialog=new FolderBrowserDialog()){
                    dialog.Description="Выберите папку сборки с подпапкой mods";
                    if(dialog.ShowDialog(this)!=DialogResult.OK) {
                        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],result=""}));
                        return;
                    }
                    data["path"]=dialog.SelectedPath;
                }
                break;
        }
        if(worker.HasExited) {
            panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],error="Перезапустите лаунчер. Служба запуска остановлена."}));
            return;
        }
        byte[] bytes=Encoding.UTF8.GetBytes(json.Serialize(data)+"\n");
        worker.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
        worker.StandardInput.BaseStream.Flush();
    }
}

